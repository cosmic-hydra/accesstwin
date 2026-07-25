import { BrowserWindow } from 'electron'
import type { PlannerEvent, PlannerTrigger, WorldState } from '../shared/types'
import { ReasoningAgent } from './agent'
import { captureScreen } from './capture'
import { learnLocally } from './hermes-client'
import { addActivity, getMemory } from './memory'
import { openClawBridge } from './openclaw-bridge'
import { executeTools, type ToolContext } from './tools'
import {
  buildWorldState,
  evaluateTriggers,
  getPreviousWorldState,
  recordActivity
} from './world-state'
import { IpcChannels } from '../shared/ipc-channels'

const COOLDOWN_MS = 15_000
const FALLBACK_MS = 60_000
const POLL_MS = 2_500 // lightweight local checks only (no API)

export class Planner {
  private agent: ReasoningAgent
  private overlay: BrowserWindow | null = null
  private panel: BrowserWindow | null = null
  private running = false
  private busy = false
  private lastIntervention = 0
  private lastCheck = 0
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private prevWorld: WorldState | null = null

  constructor(agent: ReasoningAgent) {
    this.agent = agent
  }

  setWindows(overlay: BrowserWindow | null, panel: BrowserWindow | null): void {
    this.overlay = overlay
    this.panel = panel
  }

  start(): void {
    if (this.running) return
    this.running = true
    console.log('[planner] Event-driven planner started')

    // Local poll for window/stuck detection — does NOT call Gemini unless trigger fires
    this.pollTimer = setInterval(() => this.tick(), POLL_MS)
  }

  stop(): void {
    this.running = false
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
    console.log('[planner] Stopped')
  }

  isRunning(): boolean {
    return this.running
  }

  /** External triggers: hotkey help, permission granted, etc. */
  async trigger(trigger: PlannerTrigger, detail?: string): Promise<void> {
    if (!this.running && trigger !== 'manual' && trigger !== 'user_help') return
    await this.runCycle({ trigger, detail, timestamp: Date.now() })
  }

  private async tick(): Promise<void> {
    if (!this.running || this.busy) return
    const mem = getMemory()
    if (mem.paused) return

    try {
      // Lightweight capture for change detection only when enough time passed
      const now = Date.now()
      if (now - this.lastCheck < POLL_MS - 100) return
      this.lastCheck = now

      const capture = await captureScreen()
      const ws = buildWorldState(capture)
      const trigger = evaluateTriggers(ws, this.prevWorld)

      // Fix window_changed: prev is before build overwrote tracking
      let resolved: PlannerTrigger | null = trigger
      if (this.prevWorld) {
        if (
          ws.windowTitle !== this.prevWorld.windowTitle ||
          ws.currentApp !== this.prevWorld.currentApp
        ) {
          resolved = 'window_changed'
        } else if (ws.userActivity === 'stuck' && this.prevWorld.userActivity !== 'stuck') {
          resolved = 'user_stuck'
        }
      }

      this.prevWorld = { ...ws, screenshot: '' } // don't keep huge base64 in prev

      if (resolved) {
        if (now - this.lastIntervention < COOLDOWN_MS && resolved !== 'user_help') {
          return
        }
        await this.runCycle({
          trigger: resolved,
          detail: resolved,
          timestamp: now
        })
        return
      }

      // Fallback check-in after sustained activity without intervention
      if (
        now - this.lastIntervention > FALLBACK_MS &&
        ws.userActivity !== 'idle' &&
        now - this.lastIntervention > FALLBACK_MS
      ) {
        // Only check-in if we haven't intervened recently and user is active
        if (ws.userActivity === 'stuck' || ws.stuckSignals.length > 0) {
          await this.runCycle({
            trigger: 'fallback_checkin',
            detail: 'fallback_checkin',
            timestamp: now
          })
        }
      }
    } catch (err) {
      // Screen capture may fail without permission — don't spam
      if (String(err).includes('permission') || String(err).includes('No screen')) {
        // silent
      } else {
        console.error('[planner] tick error:', err)
      }
    }
  }

  private async runCycle(event: PlannerEvent): Promise<void> {
    if (this.busy) return
    const mem = getMemory()
    if (mem.paused && event.trigger !== 'manual') return

    // Cooldown except help/permission/manual
    const bypass =
      event.trigger === 'user_help' ||
      event.trigger === 'permission_granted' ||
      event.trigger === 'manual'
    if (!bypass && Date.now() - this.lastIntervention < COOLDOWN_MS) {
      return
    }

    this.busy = true
    this.sendStatus('thinking')

    try {
      if (this.overlay && !this.overlay.isDestroyed()) {
        this.overlay.webContents.send(IpcChannels.SET_BUDDY_STATE, 'thinking')
      }

      const capture = await captureScreen()
      const worldState = buildWorldState(capture)
      this.prevWorld = { ...worldState, screenshot: '' }

      addActivity(worldState.currentApp, `trigger:${event.trigger}`)

      console.log(
        `[planner] Cycle: ${event.trigger} | app=${worldState.currentApp} activity=${worldState.userActivity}`
      )

      const toolCalls = await this.agent.reason(
        worldState,
        event.detail || event.trigger
      )

      const ctx: ToolContext = {
        overlay: this.overlay,
        permissionLevel: getMemory().permissionLevel,
        onPermissionRequest: () => {
          /* panel can show later */
        }
      }

      const results = await executeTools(toolCalls, ctx)
      console.log('[planner] Tool results:', results.join(' | '))

      const didSomething = toolCalls.some((c) => c.name !== 'do_nothing')
      const toolNames = toolCalls.map((c) => c.name)

      // Report to OpenClaw main agent (plugin bridge) when online
      void openClawBridge.reportEvent({
        trigger: event.trigger,
        tools: toolNames,
        goal: worldState.currentGoal
      })

      if (didSomething) {
        this.lastIntervention = Date.now()
        this.sendStatus('waiting')

        // Hermes self-improvement: distill intervention into a skill draft
        const observation =
          worldState.stuckSignals[0] ||
          `User in ${worldState.currentApp} (${worldState.userActivity})`
        const action = toolNames.filter((n) => n !== 'do_nothing').join(', ')
        void openClawBridge
          .learn({
            observation,
            action,
            outcome: results.join(' | ').slice(0, 500),
            app: worldState.currentApp,
            goal: worldState.currentGoal
          })
          .then((r) => {
            const offline = r && typeof r === 'object' && 'offline' in r && (r as { offline?: boolean }).offline
            if (offline) {
              const path = learnLocally({
                observation,
                action,
                outcome: results.join(' | ').slice(0, 500),
                app: worldState.currentApp,
                goal: worldState.currentGoal
              })
              console.log('[planner] Hermes skill draft (local):', path)
            } else {
              console.log('[planner] Hermes learn via OpenClaw:', r)
            }
          })

        if (this.overlay && !this.overlay.isDestroyed()) {
          setTimeout(() => {
            if (this.overlay && !this.overlay.isDestroyed()) {
              this.overlay.webContents.send(IpcChannels.SET_BUDDY_STATE, 'waiting')
            }
          }, 4000)
        }
      } else {
        this.sendStatus('idle')
        if (this.overlay && !this.overlay.isDestroyed()) {
          this.overlay.webContents.send(IpcChannels.SET_BUDDY_STATE, 'idle')
        }
      }

      recordActivity()
    } catch (err) {
      console.error('[planner] cycle failed:', err)
      this.sendStatus('idle')
    } finally {
      this.busy = false
    }
  }

  private sendStatus(status: string): void {
    if (this.panel && !this.panel.isDestroyed()) {
      this.panel.webContents.send(IpcChannels.STATUS, { status })
    }
  }
}

// re-export for index if needed
export { getPreviousWorldState }
