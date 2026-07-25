# AccessTwin — Adaptive AI Operating Layer

> Hackathon MVP: a 10-minute demo of an event-driven AI companion that watches your screen, reasons with Gemini tool calling, and helps via an **AI Cursor Buddy** — not a chatbot.

## What it is

AccessTwin is a transparent Electron overlay that:

1. **Captures** the screen only when something meaningful happens (window change, stuck signals, hotkey)
2. Builds a **World State** abstraction (task, goal, attention — not raw pixels)
3. Calls **Gemini 2.0 Flash** with function calling (`draw_overlay`, `show_thought`, `speak`, …)
4. Executes tools through a **permission gate** (Observe → Automate)
5. Renders help via the **AI Cursor Buddy** + canvas annotations + optional TTS

Inspired by patterns from [OpenClaw](https://github.com/openclaw/openclaw) (personal agent, canvas, device-local) and [Hermes Agent](https://github.com/nousresearch/hermes-agent) (tool registry, memory that grows with you) — reimagined as a *screen-native operating layer*.

## Quick start

```bash
cd accesstwin
cp .env.example .env
# Add GEMINI_API_KEY from https://aistudio.google.com/apikey

npm install
npm run dev
```

**macOS permissions required:**

- **Screen Recording** — System Settings → Privacy & Security → Screen Recording → AccessTwin / Electron
- **Accessibility** — only if you raise permission to Click/Type (nut-js)

Without a Gemini key the app runs in **demo mode** (scripted tool calls for stuck/help scenarios).

## Hotkeys

| Shortcut | Action |
|---|---|
| `⌃⇧Space` | Ask for help (forces a reasoning cycle) |
| `⌃⇧A` | Show control panel |
| Double-click buddy | Ask for help |

## Architecture (MVP)

```
Triggers → Capture → World State → Gemini tools → Permission gate → Overlay
```

~20 source files. No SQLite, no OCR pipeline — Gemini reads screenshots directly; memory is a JSON file.

### Project layout

```
src/main/       Electron main: capture, world-state, agent, planner, tools, memory
src/overlay/    Transparent always-on-top UI: buddy, canvas, thought bubbles, TTS
src/panel/      Minimal onboarding + permission slider
src/shared/     Types + IPC channel registry
src/preload/    Secure bridges for overlay & panel
```

## Permission ladder

| Level | Name | Allows |
|---|---|---|
| 0 | Observe | Silent learning |
| 1 | Suggest | Thought bubbles |
| 2 | **Draw** (default) | Highlights, arrows, dim/spotlight |
| 3 | Speak | TTS |
| 4 | Click | Mouse automation (nut-js) |
| 5 | Type | Keyboard automation |
| 6 | Automate | Multi-step chains |

## Demo scenarios

1. **Stuck user** — repeated focus in one region → thought bubble + glow/pulse  
2. **Resumption** — window change with a remembered goal → “you were working on…”  
3. **Permission escalation** — `request_permission` → user grants → click/type  

## Scripts

```bash
npm run dev       # HMR development
npm run build     # Production compile
npm run start     # Preview production build
npm run typecheck # tsc --noEmit
```

## Vendored agent frameworks

OpenClaw and Hermes Agent are included as **git submodules** under `vendor/` for reference and future integration (tool-calling patterns, memory, device-local agents).

| Path | Upstream |
|---|---|
| `vendor/openclaw` | [openclaw/openclaw](https://github.com/openclaw/openclaw) |
| `vendor/hermes-agent` | [NousResearch/hermes-agent](https://github.com/nousresearch/hermes-agent) |

### Clone with submodules

```bash
git clone --recurse-submodules https://github.com/cosmic-hydra/accesstwin.git
# or after a normal clone:
git submodule update --init --recursive
```

### Update submodules to latest upstream

```bash
git submodule update --remote --merge
```

AccessTwin’s MVP does **not** require building OpenClaw or Hermes to run. They are co-located so we can borrow architecture (tool registry, personal agent loop, canvas, skills/memory) while shipping the overlay demo independently.

## License

MIT (AccessTwin). OpenClaw and Hermes Agent retain their own upstream licenses — see each `vendor/*/LICENSE` or README.
