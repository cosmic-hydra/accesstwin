import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels } from '../shared/ipc-channels'

contextBridge.exposeInMainWorld('accesstwin', {
  getState: () => ipcRenderer.invoke(IpcChannels.GET_STATE),
  setPermission: (level: number) => ipcRenderer.invoke(IpcChannels.SET_PERMISSION, level),
  setPaused: (paused: boolean) => ipcRenderer.invoke(IpcChannels.SET_PAUSED, paused),
  completeOnboarding: (payload: { primaryInput: string | null; language: string | null }) =>
    ipcRenderer.invoke(IpcChannels.COMPLETE_ONBOARDING, payload),
  onStateUpdated: (cb: (state: unknown) => void) => {
    const handler = (_: unknown, s: unknown): void => cb(s)
    ipcRenderer.on(IpcChannels.STATE_UPDATED, handler)
    return () => ipcRenderer.removeListener(IpcChannels.STATE_UPDATED, handler)
  },
  onStatus: (cb: (status: unknown) => void) => {
    const handler = (_: unknown, s: unknown): void => cb(s)
    ipcRenderer.on(IpcChannels.STATUS, handler)
    return () => ipcRenderer.removeListener(IpcChannels.STATUS, handler)
  },
  triggerHelp: () => ipcRenderer.send(IpcChannels.HELP_REQUESTED),
  triggerReasoning: () => ipcRenderer.send(IpcChannels.TRIGGER_REASONING)
})
