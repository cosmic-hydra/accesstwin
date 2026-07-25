import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels } from '../shared/ipc-channels'

contextBridge.exposeInMainWorld('accesstwin', {
  onDraw: (cb: (cmd: unknown) => void) => {
    const handler = (_: unknown, cmd: unknown): void => cb(cmd)
    ipcRenderer.on(IpcChannels.DRAW, handler)
    return () => ipcRenderer.removeListener(IpcChannels.DRAW, handler)
  },
  onClearDrawings: (cb: () => void) => {
    const handler = (): void => cb()
    ipcRenderer.on(IpcChannels.CLEAR_DRAWINGS, handler)
    return () => ipcRenderer.removeListener(IpcChannels.CLEAR_DRAWINGS, handler)
  },
  onShowThought: (cb: (payload: unknown) => void) => {
    const handler = (_: unknown, p: unknown): void => cb(p)
    ipcRenderer.on(IpcChannels.SHOW_THOUGHT, handler)
    return () => ipcRenderer.removeListener(IpcChannels.SHOW_THOUGHT, handler)
  },
  onHideThought: (cb: () => void) => {
    const handler = (): void => cb()
    ipcRenderer.on(IpcChannels.HIDE_THOUGHT, handler)
    return () => ipcRenderer.removeListener(IpcChannels.HIDE_THOUGHT, handler)
  },
  onMoveBuddy: (cb: (payload: unknown) => void) => {
    const handler = (_: unknown, p: unknown): void => cb(p)
    ipcRenderer.on(IpcChannels.MOVE_BUDDY, handler)
    return () => ipcRenderer.removeListener(IpcChannels.MOVE_BUDDY, handler)
  },
  onBuddyState: (cb: (state: string) => void) => {
    const handler = (_: unknown, s: string): void => cb(s)
    ipcRenderer.on(IpcChannels.SET_BUDDY_STATE, handler)
    return () => ipcRenderer.removeListener(IpcChannels.SET_BUDDY_STATE, handler)
  },
  onSpeak: (cb: (payload: unknown) => void) => {
    const handler = (_: unknown, p: unknown): void => cb(p)
    ipcRenderer.on(IpcChannels.SPEAK, handler)
    return () => ipcRenderer.removeListener(IpcChannels.SPEAK, handler)
  },
  onAskUser: (cb: (payload: unknown) => void) => {
    const handler = (_: unknown, p: unknown): void => cb(p)
    ipcRenderer.on(IpcChannels.ASK_USER, handler)
    return () => ipcRenderer.removeListener(IpcChannels.ASK_USER, handler)
  },
  onRequestPermission: (cb: (payload: unknown) => void) => {
    const handler = (_: unknown, p: unknown): void => cb(p)
    ipcRenderer.on(IpcChannels.REQUEST_PERMISSION, handler)
    return () => ipcRenderer.removeListener(IpcChannels.REQUEST_PERMISSION, handler)
  },
  onCelebrate: (cb: () => void) => {
    const handler = (): void => cb()
    ipcRenderer.on(IpcChannels.CELEBRATE, handler)
    return () => ipcRenderer.removeListener(IpcChannels.CELEBRATE, handler)
  },

  interactiveEnter: () => ipcRenderer.send(IpcChannels.INTERACTIVE_ENTER),
  interactiveLeave: () => ipcRenderer.send(IpcChannels.INTERACTIVE_LEAVE),
  userResponse: (payload: unknown) => ipcRenderer.send(IpcChannels.USER_RESPONSE, payload),
  permissionResponse: (payload: unknown) =>
    ipcRenderer.send(IpcChannels.PERMISSION_RESPONSE, payload),
  cursorPosition: (pos: { x: number; y: number }) =>
    ipcRenderer.send(IpcChannels.CURSOR_POSITION, pos),
  speechDone: () => ipcRenderer.send(IpcChannels.SPEECH_DONE),
  helpRequested: () => ipcRenderer.send(IpcChannels.HELP_REQUESTED)
})
