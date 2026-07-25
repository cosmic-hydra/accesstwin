# AccessTwin Monorepo

> **Adaptive AI Operating Layer** — OpenClaw as the main agent, Hermes for self-improvement, AccessTwin as the screen overlay **inside OpenClaw**.

```
                    ┌─────────────────────────────────────┐
                    │           OpenClaw (main agent)     │
                    │  gateway · channels · tool loop     │
                    │  extensions/accesstwin  ← plugin    │
                    │  apps/accesstwin        ← overlay   │
                    └──────────────┬──────────────────────┘
                                   │ bridge :18789
                    ┌──────────────▼──────────────────────┐
                    │     AccessTwin Electron overlay     │
                    │  World State · Buddy · Canvas · TTS │
                    └──────────────┬──────────────────────┘
                                   │ learn events
                    ┌──────────────▼──────────────────────┐
                    │     Hermes Agent (self-improve)     │
                    │  skill drafts · learning loop       │
                    └─────────────────────────────────────┘
```

## Layout

```
.
├── openclaw/                      # OpenClaw — main personal AI agent
│   ├── apps/accesstwin/           # ★ AccessTwin Electron MVP (overlay + panel)
│   ├── extensions/accesstwin/     # ★ Plugin: tools + HTTP bridge + Hermes learn
│   ├── extensions/…               # Upstream OpenClaw plugins
│   └── src/                       # OpenClaw core
├── hermes-agent/                  # Hermes — self-improving agent (skills loop)
├── package.json                   # Monorepo scripts
└── README.md
```

## What each piece does

| Piece | Responsibility |
|---|---|
| **OpenClaw** | Main agent runtime: multi-channel assistant, gateway, plugin tools. AccessTwin plugs in here. |
| **`extensions/accesstwin`** | Registers `accesstwin_*` tools on the OpenClaw agent; local bridge API; calls Hermes after interventions. |
| **`apps/accesstwin`** | Transparent always-on-top overlay: capture, World State, Gemini tool calling, AI Cursor Buddy. |
| **Hermes Agent** | Closed learning loop — turns AccessTwin interventions into durable skills under `skills/accesstwin` / `memory/hermes-skills`. |

## Quick start (demo overlay)

```bash
git clone https://github.com/cosmic-hydra/accesstwin.git
cd accesstwin
npm install
cp openclaw/apps/accesstwin/.env.example openclaw/apps/accesstwin/.env
# Add GEMINI_API_KEY

npm run accesstwin:dev
```

Hotkeys: `⌃⇧Space` help · `⌃⇧A` panel · double-click buddy for help.

## OpenClaw + Hermes (full stack)

```bash
# Terminal 1 — OpenClaw (loads extensions/accesstwin when enabled in config)
cd openclaw
pnpm install
pnpm dev   # or your usual openclaw gateway flow

# Terminal 2 — Overlay
npm run accesstwin:dev

# Hermes is invoked on learn events (skill drafts). Optional full Hermes CLI:
cd hermes-agent && cat README.md
```

Plugin config (OpenClaw):

```json
{
  "plugins": {
    "entries": {
      "accesstwin": {
        "enabled": true,
        "config": {
          "gatewayPort": 18789,
          "enableHermesImprove": true,
          "hermesPath": "../hermes-agent",
          "appPath": "apps/accesstwin"
        }
      }
    }
  }
}
```

## OpenClaw tools (main agent)

- `accesstwin_status` · `accesstwin_help` · `accesstwin_draw`
- `accesstwin_thought` · `accesstwin_set_permission`
- `accesstwin_learn` → **Hermes self-improve**

## Attribution

- [OpenClaw](https://github.com/openclaw/openclaw) — personal AI assistant (vendored tree under `openclaw/`)
- [Hermes Agent](https://github.com/nousresearch/hermes-agent) — self-improving agent (vendored under `hermes-agent/`)
- AccessTwin — original overlay MVP by cosmic-hydra

Upstream licenses apply to vendored trees; AccessTwin-authored code is MIT.

## Scripts

| Script | Action |
|---|---|
| `npm run accesstwin:dev` | Run overlay demo |
| `npm run accesstwin:build` | Build overlay |
| `npm run openclaw:install` | `pnpm install` in OpenClaw |
| `npm run openclaw:dev` | OpenClaw dev |
