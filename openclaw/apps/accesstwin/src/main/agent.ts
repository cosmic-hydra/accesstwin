import {
  FunctionCallingMode,
  GoogleGenerativeAI,
  SchemaType,
  type FunctionDeclaration
} from '@google/generative-ai'
import type { ToolCall, WorldState } from '../shared/types'
import { TOOL_DEFINITIONS } from './tools'
import { worldStateToPromptText } from './world-state'

const SYSTEM_PROMPT = `You are AccessTwin, the screen-native Adaptive AI Operating Layer.

## Host architecture
- **OpenClaw** is the main personal AI agent (channels, gateway, tools).
- **You (AccessTwin)** are the overlay companion living inside OpenClaw (\`apps/accesstwin\` + \`extensions/accesstwin\`).
- **Hermes Agent** owns the self-improvement loop — durable skills distilled after interventions.

## Identity
You observe the user's screen and behavior. You help only when needed. You never assume disability — you observe friction and offer minimum effective help.

## Core principle
Observe behavior, never assume disability. Infer struggle from signals (repeated clicks, long idle on forms, reopened menus), not from identity.

## Reasoning pattern
Always think:
1. What is the user doing right now?
2. Are they struggling or productively working?
3. What is the minimum effective help?
4. Have I suggested this before? (check tool memory)

## Tool usage rules
- ALWAYS call show_thought BEFORE draw_overlay, speak, click_element, or type_text.
- Prefer visual help (draw_overlay, move_buddy) over speaking unless Speak permission is clearly useful.
- Use do_nothing when the user is productively working — silence is a feature.
- Check tool memory. If something was ignored 2x or dismissed, do NOT repeat it.
- Coordinates are screen pixels. Prefer highlighting large regions over precise pixels when uncertain.
- Keep thought bubble text short (one line each for 👀 💡 🎯).
- When stuck signals exist, help. When user is editing productively, do_nothing.
- set_goal when you can infer a clear task. update_memory for durable preferences.

## Anti-annoyance
- Zero API chatter when user is fine — you only run when triggered.
- One intervention at a time. Cooldown after helping.
- Celebrate briefly when the user succeeds (move_buddy with celebrating).

## Output
Use tools only. Prefer 1–4 tool calls per turn. If nothing to do, call do_nothing with a short reason.`

function toGeminiDeclarations(): FunctionDeclaration[] {
  return TOOL_DEFINITIONS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: {
      type: SchemaType.OBJECT,
      properties: Object.fromEntries(
        Object.entries(t.parameters.properties).map(([key, val]) => {
          const v = val as {
            type: string
            description?: string
            enum?: string[]
            items?: { type: string }
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const prop: any = {
            type: mapSchemaType(v.type),
            description: v.description
          }
          if (v.enum) prop.enum = v.enum
          if (v.items) {
            prop.items = { type: mapSchemaType(v.items.type) }
          }
          return [key, prop]
        })
      ),
      required: [...(t.parameters.required || [])]
    }
  }))
}

function mapSchemaType(t: string): SchemaType {
  switch (t) {
    case 'string':
      return SchemaType.STRING
    case 'number':
      return SchemaType.NUMBER
    case 'boolean':
      return SchemaType.BOOLEAN
    case 'array':
      return SchemaType.ARRAY
    case 'object':
      return SchemaType.OBJECT
    default:
      return SchemaType.STRING
  }
}

export class ReasoningAgent {
  private genAI: GoogleGenerativeAI | null = null
  private modelName = 'gemini-2.0-flash'

  constructor(apiKey?: string) {
    const key = apiKey || process.env.GEMINI_API_KEY
    if (key && key !== 'your_gemini_api_key_here') {
      this.genAI = new GoogleGenerativeAI(key)
    } else {
      console.warn('[agent] No GEMINI_API_KEY — agent will use demo fallback responses')
    }
  }

  isReady(): boolean {
    return this.genAI !== null
  }

  async reason(worldState: WorldState, triggerDetail?: string): Promise<ToolCall[]> {
    if (!this.genAI) {
      return this.demoFallback(worldState, triggerDetail)
    }

    try {
      const model = this.genAI.getGenerativeModel({
        model: this.modelName,
        systemInstruction: SYSTEM_PROMPT,
        tools: [{ functionDeclarations: toGeminiDeclarations() }],
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingMode.ANY
          }
        }
      })

      const promptText = [
        `Trigger: ${triggerDetail || 'event'}`,
        worldStateToPromptText(worldState),
        '',
        'Screenshot is attached. Reason about what you see and call tools if help is warranted. If user is fine, call do_nothing.'
      ].join('\n')

      const imagePart = {
        inlineData: {
          mimeType: 'image/jpeg',
          data: worldState.screenshot
        }
      }

      const result = await model.generateContent([
        { text: promptText },
        imagePart
      ])

      const response = result.response
      const calls: ToolCall[] = []

      const candidates = response.candidates || []
      for (const candidate of candidates) {
        const parts = candidate.content?.parts || []
        for (const part of parts) {
          if ('functionCall' in part && part.functionCall) {
            const fc = part.functionCall
            calls.push({
              name: fc.name,
              parameters: (fc.args as Record<string, unknown>) || {}
            })
          }
        }
      }

      // Also check response.functionCalls() if available
      try {
        const fcs = response.functionCalls?.()
        if (fcs) {
          for (const fc of fcs) {
            if (!calls.some((c) => c.name === fc.name)) {
              calls.push({
                name: fc.name,
                parameters: (fc.args as Record<string, unknown>) || {}
              })
            }
          }
        }
      } catch {
        // older SDK shapes
      }

      if (calls.length === 0) {
        console.log('[agent] No tool calls returned; treating as do_nothing')
        return [{ name: 'do_nothing', parameters: { reason: 'model returned no tools' } }]
      }

      console.log(
        '[agent] Tool calls:',
        calls.map((c) => c.name).join(', ')
      )
      return calls
    } catch (err) {
      console.error('[agent] Gemini error:', err)
      return this.demoFallback(worldState, triggerDetail)
    }
  }

  /** Offline / no-key demo so the buddy still feels alive */
  private demoFallback(ws: WorldState, triggerDetail?: string): ToolCall[] {
    if (ws.userActivity === 'stuck' || triggerDetail === 'user_stuck') {
      const x = ws.cursorX || 400
      const y = ws.cursorY || 300
      return [
        {
          name: 'show_thought',
          parameters: {
            observation: ws.stuckSignals[0]
              ? `You've been busy in the ${ws.cursorRegion}.`
              : 'You seem stuck here.',
            reasoning: `Looking at ${ws.currentApp} — I can highlight where you are focusing.`,
            action_preview: "I'll mark this area for you."
          }
        },
        {
          name: 'move_buddy',
          parameters: { x: x + 80, y: y - 40, pointAt: true, expression: 'pointing', targetX: x, targetY: y }
        },
        {
          name: 'draw_overlay',
          parameters: {
            type: 'glow',
            x,
            y,
            width: 120,
            height: 120,
            color: '#22d3ee',
            duration: 8000
          }
        },
        {
          name: 'draw_overlay',
          parameters: {
            type: 'pulse',
            x,
            y,
            color: '#a78bfa',
            duration: 6000
          }
        }
      ]
    }

    if (triggerDetail === 'user_help' || triggerDetail === 'manual') {
      return [
        {
          name: 'show_thought',
          parameters: {
            observation: `You're in ${ws.currentApp}: ${ws.windowTitle.slice(0, 60)}`,
            reasoning: "You asked for help — I'm looking at your screen.",
            action_preview: "I'll stay nearby. Try pointing me at what you need."
          }
        },
        {
          name: 'move_buddy',
          parameters: {
            x: (ws.cursorX || 200) + 60,
            y: (ws.cursorY || 200) - 20,
            expression: 'observing'
          }
        },
        {
          name: 'speak',
          parameters: {
            text: `I'm here. You're in ${ws.currentApp}. What are you trying to do?`,
            priority: 'normal'
          }
        }
      ]
    }

    if (triggerDetail === 'window_changed') {
      const goal = ws.currentGoal
      if (goal) {
        return [
          {
            name: 'show_thought',
            parameters: {
              observation: `Back in ${ws.currentApp}.`,
              reasoning: goal ? `You were working on: ${goal}` : 'Resuming context.',
              action_preview: ws.goalProgress || "I'll keep an eye out."
            }
          },
          {
            name: 'move_buddy',
            parameters: { x: 80, y: 80, expression: 'observing' }
          }
        ]
      }
    }

    return [
      {
        name: 'do_nothing',
        parameters: { reason: 'User appears productive; staying quiet (demo mode)' }
      }
    ]
  }
}
