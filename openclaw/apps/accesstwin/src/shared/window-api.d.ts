import type {
  AskUserPayload,
  BuddyMovePayload,
  BuddyState,
  DrawCommand,
  MemoryState,
  PermissionRequestPayload,
  SpeakPayload,
  ThoughtPayload
} from './types'

/** Combined preload bridge surface (overlay + panel). Each window only exposes its subset at runtime. */
export interface AccessTwinAPI {
  // Overlay
  onDraw?: (cb: (cmd: DrawCommand) => void) => () => void
  onClearDrawings?: (cb: () => void) => () => void
  onShowThought?: (cb: (p: ThoughtPayload) => void) => () => void
  onHideThought?: (cb: () => void) => () => void
  onMoveBuddy?: (cb: (p: BuddyMovePayload) => void) => () => void
  onBuddyState?: (cb: (s: BuddyState) => void) => () => void
  onSpeak?: (cb: (p: SpeakPayload) => void) => () => void
  onAskUser?: (cb: (p: AskUserPayload) => void) => () => void
  onRequestPermission?: (cb: (p: PermissionRequestPayload) => void) => () => void
  onCelebrate?: (cb: () => void) => () => void
  interactiveEnter?: () => void
  interactiveLeave?: () => void
  userResponse?: (payload: unknown) => void
  permissionResponse?: (payload: unknown) => void
  cursorPosition?: (pos: { x: number; y: number }) => void
  speechDone?: () => void
  helpRequested?: () => void

  // Panel
  getState?: () => Promise<MemoryState>
  setPermission?: (level: number) => Promise<MemoryState>
  setPaused?: (paused: boolean) => Promise<MemoryState>
  completeOnboarding?: (payload: {
    primaryInput: string | null
    language: string | null
  }) => Promise<MemoryState>
  onStateUpdated?: (cb: (state: MemoryState) => void) => () => void
  onStatus?: (cb: (status: { status: string }) => void) => () => void
  triggerHelp?: () => void
  triggerReasoning?: () => void
}

declare global {
  interface Window {
    accesstwin: AccessTwinAPI
  }
}

export {}
