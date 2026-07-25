import type { CaptureResult, PlannerTrigger, UserActivity, WorldState } from '../shared/types'
import { getMemory } from './memory'
import { getCursorPosition } from './capture'

interface LocalTracking {
  lastWindowTitle: string
  lastApp: string
  lastActivity: UserActivity
  lastActiveAt: number
  clickRegions: Map<string, { count: number; lastAt: number }>
  lastCursorRegion: string
  idleMs: number
}

const tracking: LocalTracking = {
  lastWindowTitle: '',
  lastApp: '',
  lastActivity: 'active',
  lastActiveAt: Date.now(),
  clickRegions: new Map(),
  lastCursorRegion: 'center',
  idleMs: 0
}

let previousWorldState: WorldState | null = null

export function recordClick(x: number, y: number, screenW = 1920, screenH = 1080): void {
  const region = regionFor(x, y, screenW, screenH)
  const existing = tracking.clickRegions.get(region) || { count: 0, lastAt: 0 }
  // Reset if older than 60s
  if (Date.now() - existing.lastAt > 60_000) {
    existing.count = 0
  }
  existing.count += 1
  existing.lastAt = Date.now()
  tracking.clickRegions.set(region, existing)
  tracking.lastActiveAt = Date.now()
  tracking.lastCursorRegion = region
}

export function recordActivity(): void {
  tracking.lastActiveAt = Date.now()
}

function regionFor(x: number, y: number, w: number, h: number): string {
  const col = x < w / 3 ? 'left' : x < (2 * w) / 3 ? 'center' : 'right'
  const row = y < h / 3 ? 'top' : y < (2 * h) / 3 ? 'middle' : 'bottom'
  return `${row}-${col}`
}

function humanRegion(region: string): string {
  const map: Record<string, string> = {
    'top-left': 'top-left area',
    'top-center': 'top toolbar area',
    'top-right': 'top-right toolbar area',
    'middle-left': 'left sidebar area',
    'middle-center': 'center of screen',
    'middle-right': 'right panel area',
    'bottom-left': 'bottom-left area',
    'bottom-center': 'bottom bar area',
    'bottom-right': 'bottom-right area'
  }
  return map[region] || region
}

function detectActivity(capture: CaptureResult): UserActivity {
  const idleMs = Date.now() - tracking.lastActiveAt
  tracking.idleMs = idleMs

  const stuck = getStuckSignals()
  if (stuck.length > 0) return 'stuck'
  if (idleMs > 30_000) return 'idle'
  if (idleMs > 8_000) return 'reading'

  const title = capture.activeWindowTitle.toLowerCase()
  if (title.includes('search') || title.includes('google') || title.includes('find')) {
    return 'searching'
  }
  if (
    title.includes('word') ||
    title.includes('docs') ||
    title.includes('code') ||
    title.includes('notepad') ||
    title.includes('pages') ||
    title.includes('canva') ||
    title.includes('figma')
  ) {
    return 'editing'
  }
  return 'active'
}

function getStuckSignals(): string[] {
  const signals: string[] = []
  const now = Date.now()

  for (const [region, data] of tracking.clickRegions) {
    if (now - data.lastAt < 45_000 && data.count >= 3) {
      signals.push(`clicked ${humanRegion(region)} ${data.count}x`)
    }
  }

  if (tracking.idleMs > 45_000 && tracking.lastActivity !== 'idle') {
    signals.push(`idle ${Math.round(tracking.idleMs / 1000)}s`)
  }

  return signals
}

export function buildWorldState(capture: CaptureResult): WorldState {
  const memory = getMemory()
  const activity = detectActivity(capture)
  const stuckSignals = getStuckSignals()
  const cursor = getCursorPosition()
  const primaryW = capture.width || 1280
  const primaryH = capture.height || 720
  // Map capture coords roughly; cursor is screen coords
  const region = regionFor(cursor.x || capture.cursorX, cursor.y || capture.cursorY, 1920, 1080)

  tracking.lastActivity = activity
  tracking.lastCursorRegion = region

  const recentActions = memory.recentActivity.entries.slice(0, 5).map((e) => {
    const ago = Math.round((Date.now() - e.timestamp) / 1000)
    return `[${ago}s ago] ${e.app}: ${e.action}`
  })

  const ws: WorldState = {
    currentApp: capture.activeApp,
    windowTitle: capture.activeWindowTitle,
    screenDescription: previousWorldState?.screenDescription || '',
    cursorRegion: humanRegion(region),
    userActivity: activity,
    stuckSignals,
    currentGoal: memory.currentGoal.goal,
    goalProgress: memory.currentGoal.progress,
    recentActions,
    behaviorNotes: memory.userProfile.behaviorNotes,
    toolMemory: memory.toolMemory.slice(-10),
    screenshot: capture.screenshot,
    cursorX: capture.cursorX,
    cursorY: capture.cursorY,
    screenWidth: primaryW,
    screenHeight: primaryH,
    timestamp: Date.now()
  }

  previousWorldState = ws
  tracking.lastWindowTitle = capture.activeWindowTitle
  tracking.lastApp = capture.activeApp

  return ws
}

/**
 * Lightweight change detection — no API calls.
 * Returns a trigger reason if something meaningful changed, else null.
 */
export function detectChange(ws: WorldState): PlannerTrigger | null {
  if (ws.windowTitle !== tracking.lastWindowTitle && tracking.lastWindowTitle !== '') {
    // lastWindowTitle already updated in buildWorldState — compare to previousWorldState carefully
  }

  // Use previous snapshot comparison via module-level history
  return null
}

export function evaluateTriggers(ws: WorldState, prev: WorldState | null): PlannerTrigger | null {
  if (!prev) return null

  if (ws.windowTitle !== prev.windowTitle || ws.currentApp !== prev.currentApp) {
    return 'window_changed'
  }

  if (ws.userActivity === 'stuck' && prev.userActivity !== 'stuck') {
    return 'user_stuck'
  }

  if (ws.userActivity === 'idle' && prev.userActivity !== 'idle') {
    // idle alone is not always a trigger — stuckSignals check
    if (ws.stuckSignals.some((s) => s.startsWith('idle'))) {
      return 'user_stuck'
    }
  }

  return null
}

export function getPreviousWorldState(): WorldState | null {
  return previousWorldState
}

export function worldStateToPromptText(ws: WorldState): string {
  return [
    '## Current World State',
    `App: ${ws.currentApp}`,
    `Window: ${ws.windowTitle}`,
    `Cursor region: ${ws.cursorRegion} (screen ~${ws.cursorX},${ws.cursorY})`,
    `User activity: ${ws.userActivity}`,
    ws.stuckSignals.length ? `Stuck signals: ${ws.stuckSignals.join('; ')}` : 'Stuck signals: none',
    `Current goal: ${ws.currentGoal || 'unknown'}`,
    `Goal progress: ${ws.goalProgress || 'n/a'}`,
    `Recent actions:\n${ws.recentActions.length ? ws.recentActions.map((a) => `  - ${a}`).join('\n') : '  (none)'}`,
    `Behavior notes: ${ws.behaviorNotes.length ? ws.behaviorNotes.join('; ') : 'none yet'}`,
    `Tool memory (recent suggestions):\n${
      ws.toolMemory.length
        ? ws.toolMemory
            .map(
              (t) =>
                `  - ${t.action} (x${t.count}, response=${t.userResponse ?? 'pending'})`
            )
            .join('\n')
        : '  (none)'
    }`
  ].join('\n')
}
