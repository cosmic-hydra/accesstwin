# AccessTwin (OpenClaw extension)

**OpenClaw** is the main agent. This plugin registers AccessTwin tools into OpenClaw’s agent loop.

**AccessTwin** (the Electron overlay) lives at [`apps/accesstwin`](../../apps/accesstwin).

**Hermes Agent** provides the self-improvement loop (skill distillation after interventions) via `src/hermes-improve.ts`, pointing at the monorepo `hermes-agent/` checkout.

## Tools

| Tool | Role |
|---|---|
| `accesstwin_status` | Overlay permission / pause / goal |
| `accesstwin_help` | Request a help cycle (World State + buddy) |
| `accesstwin_draw` | Queue screen annotations |
| `accesstwin_thought` | AI Cursor Buddy thought bubble |
| `accesstwin_set_permission` | Permission ladder 0–6 |
| `accesstwin_learn` | **Hermes** self-improve — write skill draft |

## Bridge

HTTP on `127.0.0.1:18789` (configurable):

- `GET /health` `GET /status`
- `POST /help` `/draw` `/thought` `/permission` `/learn` `/event`

The Electron app talks to this bridge when OpenClaw is running.

## Config (`plugins.entries.accesstwin`)

```json
{
  "appPath": "apps/accesstwin",
  "hermesPath": "../hermes-agent",
  "gatewayPort": 18789,
  "autoStartOverlay": false,
  "enableHermesImprove": true
}
```
