# AccessTwin App (inside OpenClaw)

Electron overlay for the **Adaptive AI Operating Layer**.

This app is nested under OpenClaw:

```
openclaw/
  apps/accesstwin/          ← you are here (overlay + panel)
  extensions/accesstwin/    ← OpenClaw main-agent plugin + Hermes bridge
```

## Roles

| Component | Role |
|---|---|
| **OpenClaw** | Main agent — messaging, gateway, tool loop |
| **AccessTwin** | Screen capture, World State, AI Cursor Buddy, tool execution on overlay |
| **Hermes** | Self-improvement — skill drafts after interventions |

## Run

```bash
# from monorepo root
npm run accesstwin:dev

# or here
npm install
cp .env.example .env   # GEMINI_API_KEY
npm run dev
```

With OpenClaw gateway + `extensions/accesstwin` loaded, the app reports events to `http://127.0.0.1:18789` and routes learning through Hermes.

Standalone mode (no OpenClaw): Gemini / demo fallback still works; skill drafts write to userData `memory/hermes-skills/`.
