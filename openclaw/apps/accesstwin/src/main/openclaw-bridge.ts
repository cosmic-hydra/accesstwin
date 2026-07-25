/**
 * Client for the OpenClaw AccessTwin plugin bridge (main agent).
 * When OpenClaw is running with extensions/accesstwin loaded, this
 * reports events and can request main-agent help.
 */
const DEFAULT_BASE = process.env.ACCESSTWIN_BRIDGE_URL || 'http://127.0.0.1:18789'

export class OpenClawBridgeClient {
  constructor(private readonly baseUrl = DEFAULT_BASE) {}

  async health(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(800) })
      return res.ok
    } catch {
      return false
    }
  }

  async reportEvent(payload: {
    trigger: string
    tools?: string[]
    goal?: string | null
  }): Promise<void> {
    await this.post('/event', payload)
  }

  async requestHelp(detail: string): Promise<unknown> {
    return this.post('/help', { detail })
  }

  async learn(payload: {
    observation: string
    action: string
    outcome?: string
    app?: string
    goal?: string | null
    userResponse?: string | null
  }): Promise<unknown> {
    return this.post('/learn', payload)
  }

  async setPermission(level: number): Promise<unknown> {
    return this.post('/permission', { level })
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000)
      })
      if (!res.ok) return { ok: false, status: res.status }
      return await res.json()
    } catch (err) {
      // OpenClaw not running — AccessTwin continues standalone with Gemini/demo
      return {
        ok: false,
        offline: true,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  }
}

export const openClawBridge = new OpenClawBridgeClient()
