import { BrowserWindow } from 'electron'
import { IpcChannels } from '../shared/ipc-channels'
import {
  DrawCommand,
  PermissionLevel,
  ThoughtPayload,
  ToolCall,
  BuddyState
} from '../shared/types'
import {
  addBehaviorNote,
  recordToolSuggestion,
  setGoal,
  shouldSuppress,
  updateGoalProgress
} from './memory'

export interface ToolContext {
  overlay: BrowserWindow | null
  permissionLevel: PermissionLevel
  onPermissionRequest?: (payload: {
    action: string
    explanation: string
    target?: string
  }) => void
}

let drawIdCounter = 0

/** Gemini function declarations for tool calling */
export const TOOL_DEFINITIONS = [
  {
    name: 'draw_overlay',
    description:
      'Draw a visual annotation on screen (circle, arrow, glow, highlight, dim, underline, number, pulse, label)',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: [
            'circle',
            'arrow',
            'glow',
            'highlight',
            'dim',
            'underline',
            'number',
            'pulse',
            'label'
          ]
        },
        x: { type: 'number', description: 'X position in screen pixels' },
        y: { type: 'number', description: 'Y position in screen pixels' },
        width: { type: 'number' },
        height: { type: 'number' },
        x2: { type: 'number', description: 'End X for arrows' },
        y2: { type: 'number', description: 'End Y for arrows' },
        label: { type: 'string' },
        color: { type: 'string', description: 'CSS color, default cyan' },
        duration: { type: 'number', description: 'Milliseconds visible, default 8000' }
      },
      required: ['type', 'x', 'y']
    }
  },
  {
    name: 'show_thought',
    description:
      'Show a thought bubble near the AI buddy explaining what you noticed and what you will do. ALWAYS call this before drawing or speaking.',
    parameters: {
      type: 'object',
      properties: {
        observation: { type: 'string', description: 'What you noticed (👀)' },
        reasoning: { type: 'string', description: 'What you think is happening (💡)' },
        action_preview: { type: 'string', description: 'What you will do (🎯)' },
        duration: { type: 'number' }
      },
      required: ['observation', 'reasoning', 'action_preview']
    }
  },
  {
    name: 'speak',
    description: 'Speak text aloud to the user via TTS',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'normal', 'high'] }
      },
      required: ['text']
    }
  },
  {
    name: 'move_buddy',
    description: 'Move the AI buddy to point at something on screen',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        pointAt: { type: 'boolean' },
        expression: {
          type: 'string',
          enum: ['idle', 'observing', 'thinking', 'pointing', 'speaking', 'waiting', 'celebrating']
        },
        targetX: { type: 'number' },
        targetY: { type: 'number' }
      },
      required: ['x', 'y']
    }
  },
  {
    name: 'ask_user',
    description: 'Ask the user a question with optional choices',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        choices: { type: 'array', items: { type: 'string' } }
      },
      required: ['question']
    }
  },
  {
    name: 'request_permission',
    description: 'Ask user permission before taking an elevated action (click/type)',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string' },
        explanation: { type: 'string' },
        target: { type: 'string' }
      },
      required: ['action', 'explanation']
    }
  },
  {
    name: 'click_element',
    description: 'Click at a screen position (requires CLICK permission)',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        explanation: { type: 'string' }
      },
      required: ['x', 'y', 'explanation']
    }
  },
  {
    name: 'type_text',
    description: 'Type text (requires TYPE permission)',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        explanation: { type: 'string' }
      },
      required: ['text', 'explanation']
    }
  },
  {
    name: 'update_memory',
    description: 'Store something learned about the user',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string' },
        value: { type: 'string' },
        confidence: { type: 'number' }
      },
      required: ['key', 'value']
    }
  },
  {
    name: 'set_goal',
    description: "Set or update the user's current goal",
    parameters: {
      type: 'object',
      properties: {
        goal: { type: 'string' },
        progress: { type: 'string' }
      },
      required: ['goal']
    }
  },
  {
    name: 'do_nothing',
    description: 'Explicitly decide not to act (and log why)',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string' }
      },
      required: ['reason']
    }
  }
] as const

const MIN_PERMISSION: Record<string, PermissionLevel> = {
  draw_overlay: PermissionLevel.DRAW,
  show_thought: PermissionLevel.SUGGEST,
  speak: PermissionLevel.SPEAK,
  move_buddy: PermissionLevel.OBSERVE,
  ask_user: PermissionLevel.SUGGEST,
  request_permission: PermissionLevel.OBSERVE,
  click_element: PermissionLevel.CLICK,
  type_text: PermissionLevel.TYPE,
  update_memory: PermissionLevel.OBSERVE,
  set_goal: PermissionLevel.OBSERVE,
  do_nothing: PermissionLevel.OBSERVE
}

function send(overlay: BrowserWindow | null, channel: string, payload: unknown): void {
  if (overlay && !overlay.isDestroyed()) {
    overlay.webContents.send(channel, payload)
  }
}

export async function executeTools(calls: ToolCall[], ctx: ToolContext): Promise<string[]> {
  const results: string[] = []

  for (const call of calls) {
    const minPerm = MIN_PERMISSION[call.name] ?? PermissionLevel.AUTOMATE
    if (ctx.permissionLevel < minPerm) {
      results.push(`blocked:${call.name} (need ${PermissionLevel[minPerm]}, have ${PermissionLevel[ctx.permissionLevel]})`)
      continue
    }

    // Anti-annoyance for repeated suggestions
    const actionKey = `${call.name}:${JSON.stringify(call.parameters).slice(0, 80)}`
    if (['draw_overlay', 'show_thought', 'speak', 'ask_user'].includes(call.name)) {
      if (shouldSuppress(actionKey)) {
        results.push(`suppressed:${call.name}`)
        continue
      }
      recordToolSuggestion(actionKey)
    }

    try {
      const result = await executeOne(call, ctx)
      results.push(result)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      results.push(`error:${call.name}: ${msg}`)
      console.error(`[tools] ${call.name} failed:`, err)
    }
  }

  return results
}

async function executeOne(call: ToolCall, ctx: ToolContext): Promise<string> {
  const p = call.parameters

  switch (call.name) {
    case 'draw_overlay': {
      const cmd: DrawCommand = {
        id: `draw-${++drawIdCounter}`,
        type: p.type as DrawCommand['type'],
        x: Number(p.x),
        y: Number(p.y),
        width: p.width != null ? Number(p.width) : undefined,
        height: p.height != null ? Number(p.height) : undefined,
        x2: p.x2 != null ? Number(p.x2) : undefined,
        y2: p.y2 != null ? Number(p.y2) : undefined,
        label: p.label != null ? String(p.label) : undefined,
        color: p.color != null ? String(p.color) : '#22d3ee',
        duration: p.duration != null ? Number(p.duration) : 8000,
        createdAt: Date.now()
      }
      send(ctx.overlay, IpcChannels.DRAW, cmd)
      return `drew:${cmd.type}@${cmd.x},${cmd.y}`
    }

    case 'show_thought': {
      const thought: ThoughtPayload = {
        observation: String(p.observation),
        reasoning: String(p.reasoning),
        action_preview: String(p.action_preview),
        duration: p.duration != null ? Number(p.duration) : 10000
      }
      send(ctx.overlay, IpcChannels.SET_BUDDY_STATE, 'speaking' satisfies BuddyState)
      send(ctx.overlay, IpcChannels.SHOW_THOUGHT, thought)
      return 'thought:shown'
    }

    case 'speak': {
      send(ctx.overlay, IpcChannels.SPEAK, {
        text: String(p.text),
        priority: (p.priority as string) || 'normal'
      })
      send(ctx.overlay, IpcChannels.SET_BUDDY_STATE, 'speaking' satisfies BuddyState)
      return 'spoke'
    }

    case 'move_buddy': {
      send(ctx.overlay, IpcChannels.MOVE_BUDDY, {
        x: Number(p.x),
        y: Number(p.y),
        pointAt: Boolean(p.pointAt),
        expression: (p.expression as BuddyState) || 'pointing',
        targetX: p.targetX != null ? Number(p.targetX) : undefined,
        targetY: p.targetY != null ? Number(p.targetY) : undefined
      })
      return `buddy:moved`
    }

    case 'ask_user': {
      send(ctx.overlay, IpcChannels.ASK_USER, {
        question: String(p.question),
        choices: Array.isArray(p.choices) ? p.choices.map(String) : undefined,
        id: `ask-${Date.now()}`
      })
      send(ctx.overlay, IpcChannels.SET_BUDDY_STATE, 'waiting' satisfies BuddyState)
      return 'asked'
    }

    case 'request_permission': {
      const payload = {
        action: String(p.action),
        explanation: String(p.explanation),
        target: p.target != null ? String(p.target) : undefined,
        id: `perm-${Date.now()}`
      }
      send(ctx.overlay, IpcChannels.REQUEST_PERMISSION, payload)
      ctx.onPermissionRequest?.(payload)
      return 'permission:requested'
    }

    case 'click_element': {
      return await performClick(Number(p.x), Number(p.y), String(p.explanation))
    }

    case 'type_text': {
      return await performType(String(p.text), String(p.explanation))
    }

    case 'update_memory': {
      const note = `${String(p.key)}: ${String(p.value)}`
      addBehaviorNote(note)
      return `memory:updated:${p.key}`
    }

    case 'set_goal': {
      setGoal(String(p.goal), p.progress != null ? String(p.progress) : null)
      if (p.progress) updateGoalProgress(String(p.progress))
      return `goal:set`
    }

    case 'do_nothing': {
      console.log(`[tools] do_nothing: ${p.reason}`)
      return `noop:${p.reason}`
    }

    default:
      return `unknown:${call.name}`
  }
}

async function performClick(x: number, y: number, explanation: string): Promise<string> {
  try {
    // Optional native automation — degrades gracefully
    const nut = await import('@nut-tree-fork/nut-js').catch(() => null)
    if (!nut) {
      console.warn('[tools] nut-js unavailable; click simulated only:', explanation, x, y)
      return `click:simulated:${x},${y}`
    }
    const { mouse, Button, Point } = nut
    await mouse.setPosition(new Point(x, y))
    await mouse.click(Button.LEFT)
    return `click:done:${x},${y}`
  } catch (err) {
    console.warn('[tools] click failed:', err)
    return `click:failed`
  }
}

async function performType(text: string, explanation: string): Promise<string> {
  try {
    const nut = await import('@nut-tree-fork/nut-js').catch(() => null)
    if (!nut) {
      console.warn('[tools] nut-js unavailable; type simulated:', explanation)
      return `type:simulated`
    }
    const { keyboard } = nut
    await keyboard.type(text)
    return `type:done`
  } catch (err) {
    console.warn('[tools] type failed:', err)
    return `type:failed`
  }
}
