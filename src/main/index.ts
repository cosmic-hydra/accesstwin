import { app, BrowserWindow, globalShortcut, screen, Tray, Menu, nativeImage } from 'electron'
import { join } from 'path'
import { config } from 'dotenv'
import { ReasoningAgent } from './agent'
import { registerIpc } from './ipc'
import { loadMemory, getMemory, setPaused, forceSave } from './memory'
import { Planner } from './planner'
import { IpcChannels } from '../shared/ipc-channels'

// Load .env from project root
config({ path: join(app.getAppPath(), '.env') })
config({ path: join(process.cwd(), '.env') })

// electron-vite dev paths
const isDev = !app.isPackaged

let overlayWindow: BrowserWindow | null = null
let panelWindow: BrowserWindow | null = null
let tray: Tray | null = null
let planner: Planner
let agent: ReasoningAgent

function createOverlayWindow(): BrowserWindow {
  const display = screen.getPrimaryDisplay()
  const { width, height } = display.bounds

  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    hasShadow: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/overlay.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.setIgnoreMouseEvents(true, { forward: true })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/overlay/index.html`)
  } else {
    win.loadFile(join(__dirname, '../renderer/overlay/index.html'))
  }

  win.once('ready-to-show', () => {
    win.showInactive()
  })

  // Reposition on display change
  screen.on('display-metrics-changed', () => {
    const d = screen.getPrimaryDisplay()
    win.setBounds(d.bounds)
  })

  return win
}

function createPanelWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 420,
    height: 640,
    show: false,
    title: 'AccessTwin',
    resizable: true,
    minimizable: true,
    webPreferences: {
      preload: join(__dirname, '../preload/panel.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/panel/index.html`)
  } else {
    win.loadFile(join(__dirname, '../renderer/panel/index.html'))
  }

  win.on('close', (e) => {
    // Hide instead of destroy on close
    if (!(app as unknown as { isQuitting?: boolean }).isQuitting) {
      e.preventDefault()
      win.hide()
    }
  })

  return win
}

function createTray(): Tray {
  // Simple 16x16 cyan circle as tray icon
  const size = 16
  const canvas = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - 7.5
      const dy = y - 7.5
      const i = (y * size + x) * 4
      if (dx * dx + dy * dy <= 36) {
        canvas[i] = 34
        canvas[i + 1] = 211
        canvas[i + 2] = 238
        canvas[i + 3] = 255
      }
    }
  }
  const img = nativeImage.createFromBuffer(canvas, { width: size, height: size })
  const t = new Tray(img)
  t.setToolTip('AccessTwin')

  const rebuild = (): void => {
    const mem = getMemory()
    const menu = Menu.buildFromTemplate([
      {
        label: mem.paused ? '▶ Resume AccessTwin' : '⏸ Pause AccessTwin',
        click: () => {
          setPaused(!mem.paused)
          if (getMemory().paused) planner.stop()
          else planner.start()
          rebuild()
        }
      },
      {
        label: 'Show Panel',
        click: () => showPanel()
      },
      {
        label: 'Ask for Help (⌃⇧Space)',
        click: () => void planner.trigger('user_help', 'user_help')
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          ;(app as unknown as { isQuitting?: boolean }).isQuitting = true
          forceSave()
          app.quit()
        }
      }
    ])
    t.setContextMenu(menu)
  }

  rebuild()
  t.on('click', () => showPanel())
  return t
}

function showPanel(): void {
  if (!panelWindow || panelWindow.isDestroyed()) {
    panelWindow = createPanelWindow()
  }
  panelWindow.show()
  panelWindow.focus()
}

function setIgnoreMouseEvents(ignore: boolean): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (ignore) {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true })
    } else {
      overlayWindow.setIgnoreMouseEvents(false)
    }
  }
}

app.whenReady().then(() => {
  loadMemory()

  agent = new ReasoningAgent(process.env.GEMINI_API_KEY)
  planner = new Planner(agent)

  overlayWindow = createOverlayWindow()
  panelWindow = createPanelWindow()
  planner.setWindows(overlayWindow, panelWindow)

  tray = createTray()

  registerIpc({
    getOverlay: () => overlayWindow,
    getPanel: () => panelWindow,
    setIgnoreMouseEvents,
    planner,
    showPanel
  })

  // Global hotkey: Ctrl+Shift+Space = ask for help
  const registered = globalShortcut.register('CommandOrControl+Shift+Space', () => {
    console.log('[hotkey] Help requested')
    void planner.trigger('user_help', 'user_help')
  })
  if (!registered) {
    console.warn('[hotkey] Failed to register Ctrl+Shift+Space')
  }

  // Also register panel toggle
  globalShortcut.register('CommandOrControl+Shift+A', () => {
    showPanel()
  })

  const mem = getMemory()
  if (!mem.paused) {
    // Delay planner start so overlay can load + user grants screen permission
    setTimeout(() => {
      planner.start()
      // First demo nudge after 3s if no key — helps verify overlay
      if (!agent.isReady()) {
        setTimeout(() => void planner.trigger('manual', 'manual'), 3000)
      }
    }, 1500)
  }

  // Show panel on first launch for onboarding
  if (!mem.userProfile.onboarded) {
    showPanel()
  }

  console.log('[AccessTwin] Ready — Adaptive AI Operating Layer')
  console.log(`[AccessTwin] Gemini: ${agent.isReady() ? 'connected' : 'demo mode (set GEMINI_API_KEY)'}`)
  console.log('[AccessTwin] Hotkeys: ⌃⇧Space help · ⌃⇧A panel')
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  forceSave()
  planner?.stop()
})

app.on('window-all-closed', () => {
  // Keep running in tray on all platforms for overlay demo
})

app.on('activate', () => {
  showPanel()
})
