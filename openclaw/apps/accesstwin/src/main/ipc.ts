import { BrowserWindow, ipcMain } from 'electron'
import { IpcChannels } from '../shared/ipc-channels'
import type { PermissionLevel, PrimaryInput } from '../shared/types'
import {
  completeOnboarding,
  getMemory,
  recordToolResponse,
  setPaused,
  setPermissionLevel
} from './memory'
import type { Planner } from './planner'
import { updateCursorPosition } from './capture'

export interface IpcContext {
  getOverlay: () => BrowserWindow | null
  getPanel: () => BrowserWindow | null
  setIgnoreMouseEvents: (ignore: boolean) => void
  planner: Planner
  showPanel: () => void
}

export function registerIpc(ctx: IpcContext): void {
  ipcMain.handle(IpcChannels.GET_STATE, () => {
    return getMemory()
  })

  ipcMain.handle(IpcChannels.SET_PERMISSION, (_e, level: PermissionLevel) => {
    setPermissionLevel(level)
    broadcastState(ctx)
    return getMemory()
  })

  ipcMain.handle(IpcChannels.SET_PAUSED, (_e, paused: boolean) => {
    setPaused(paused)
    if (paused) ctx.planner.stop()
    else ctx.planner.start()
    broadcastState(ctx)
    return getMemory()
  })

  ipcMain.handle(
    IpcChannels.COMPLETE_ONBOARDING,
    (
      _e,
      payload: { primaryInput: PrimaryInput; language: string | null }
    ) => {
      completeOnboarding(payload.primaryInput, payload.language)
      broadcastState(ctx)
      return getMemory()
    }
  )

  ipcMain.on(IpcChannels.INTERACTIVE_ENTER, () => {
    ctx.setIgnoreMouseEvents(false)
  })

  ipcMain.on(IpcChannels.INTERACTIVE_LEAVE, () => {
    ctx.setIgnoreMouseEvents(true)
  })

  ipcMain.on(
    IpcChannels.USER_RESPONSE,
    (_e, payload: { action?: string; response: 'accepted' | 'dismissed' | 'ignored'; choice?: string }) => {
      if (payload.action) {
        recordToolResponse(payload.action, payload.response)
      }
      if (payload.response === 'accepted') {
        void ctx.planner.trigger('permission_granted', payload.choice || 'accepted')
      }
    }
  )

  ipcMain.on(
    IpcChannels.PERMISSION_RESPONSE,
    (_e, payload: { accepted: boolean; action?: string }) => {
      if (payload.action) {
        recordToolResponse(payload.action, payload.accepted ? 'accepted' : 'dismissed')
      }
      if (payload.accepted) {
        void ctx.planner.trigger('permission_granted', payload.action)
      }
    }
  )

  ipcMain.on(IpcChannels.CURSOR_POSITION, (_e, pos: { x: number; y: number }) => {
    updateCursorPosition(pos.x, pos.y)
  })

  ipcMain.on(IpcChannels.HELP_REQUESTED, () => {
    void ctx.planner.trigger('user_help', 'user_help')
  })

  ipcMain.on(IpcChannels.TRIGGER_REASONING, () => {
    void ctx.planner.trigger('manual', 'manual')
  })

  ipcMain.on(IpcChannels.OPEN_PANEL, () => {
    ctx.showPanel()
  })

  ipcMain.on(IpcChannels.SPEECH_DONE, () => {
    const overlay = ctx.getOverlay()
    if (overlay && !overlay.isDestroyed()) {
      overlay.webContents.send(IpcChannels.SET_BUDDY_STATE, 'waiting')
    }
  })
}

function broadcastState(ctx: IpcContext): void {
  const state = getMemory()
  const panel = ctx.getPanel()
  if (panel && !panel.isDestroyed()) {
    panel.webContents.send(IpcChannels.STATE_UPDATED, state)
  }
}
