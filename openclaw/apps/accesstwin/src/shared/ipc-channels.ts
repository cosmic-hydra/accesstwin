/** Centralized IPC channel registry */

export const IpcChannels = {
  // Main → Overlay
  DRAW: 'overlay:draw',
  CLEAR_DRAWINGS: 'overlay:clear-drawings',
  SHOW_THOUGHT: 'overlay:show-thought',
  HIDE_THOUGHT: 'overlay:hide-thought',
  MOVE_BUDDY: 'overlay:move-buddy',
  SET_BUDDY_STATE: 'overlay:set-buddy-state',
  SPEAK: 'overlay:speak',
  ASK_USER: 'overlay:ask-user',
  REQUEST_PERMISSION: 'overlay:request-permission',
  CELEBRATE: 'overlay:celebrate',

  // Overlay → Main
  INTERACTIVE_ENTER: 'overlay:interactive-enter',
  INTERACTIVE_LEAVE: 'overlay:interactive-leave',
  USER_RESPONSE: 'overlay:user-response',
  PERMISSION_RESPONSE: 'overlay:permission-response',
  CURSOR_POSITION: 'overlay:cursor-position',
  SPEECH_DONE: 'overlay:speech-done',

  // Main ↔ Panel
  GET_STATE: 'panel:get-state',
  SET_PERMISSION: 'panel:set-permission',
  SET_PAUSED: 'panel:set-paused',
  COMPLETE_ONBOARDING: 'panel:complete-onboarding',
  STATE_UPDATED: 'panel:state-updated',
  OPEN_PANEL: 'panel:open',
  CLOSE_PANEL: 'panel:close',

  // Global
  HELP_REQUESTED: 'global:help-requested',
  TRIGGER_REASONING: 'global:trigger-reasoning',
  STATUS: 'global:status'
} as const

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels]
