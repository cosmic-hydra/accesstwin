/** AccessTwin shared types — Adaptive AI Operating Layer */

export type UserActivity = 'editing' | 'reading' | 'idle' | 'searching' | 'stuck' | 'active'

export type BuddyState =
  | 'idle'
  | 'observing'
  | 'thinking'
  | 'pointing'
  | 'speaking'
  | 'waiting'
  | 'celebrating'

export type UserResponse = 'accepted' | 'dismissed' | 'ignored' | null

export type PrimaryInput = 'keyboard' | 'mouse' | 'voice' | null

/** Permission levels: higher includes all lower capabilities */
export enum PermissionLevel {
  OBSERVE = 0,
  SUGGEST = 1,
  DRAW = 2,
  SPEAK = 3,
  CLICK = 4,
  TYPE = 5,
  AUTOMATE = 6
}

export const PERMISSION_LABELS: Record<PermissionLevel, string> = {
  [PermissionLevel.OBSERVE]: 'Observe',
  [PermissionLevel.SUGGEST]: 'Suggest',
  [PermissionLevel.DRAW]: 'Draw',
  [PermissionLevel.SPEAK]: 'Speak',
  [PermissionLevel.CLICK]: 'Click',
  [PermissionLevel.TYPE]: 'Type',
  [PermissionLevel.AUTOMATE]: 'Automate'
}

export const PERMISSION_DESCRIPTIONS: Record<PermissionLevel, string> = {
  [PermissionLevel.OBSERVE]: 'Watch screen and learn silently',
  [PermissionLevel.SUGGEST]: 'Show thought bubbles and suggestions',
  [PermissionLevel.DRAW]: 'Draw highlights, arrows, and spotlights',
  [PermissionLevel.SPEAK]: 'Speak aloud via text-to-speech',
  [PermissionLevel.CLICK]: 'Click UI elements for you',
  [PermissionLevel.TYPE]: 'Type text into fields for you',
  [PermissionLevel.AUTOMATE]: 'Chain multi-step actions autonomously'
}

export interface ToolMemoryEntry {
  action: string
  timestamp: number
  userResponse: UserResponse
  count: number
}

export interface ToolMemoryItem {
  key: string
  value: string
  confidence: number
}

export interface WorldState {
  currentApp: string
  windowTitle: string
  screenDescription: string
  cursorRegion: string
  userActivity: UserActivity
  stuckSignals: string[]
  currentGoal: string | null
  goalProgress: string | null
  recentActions: string[]
  behaviorNotes: string[]
  toolMemory: ToolMemoryEntry[]
  screenshot: string
  cursorX: number
  cursorY: number
  screenWidth: number
  screenHeight: number
  timestamp: number
}

export interface ToolCall {
  name: string
  parameters: Record<string, unknown>
}

export type DrawPrimitive =
  | 'circle'
  | 'arrow'
  | 'glow'
  | 'highlight'
  | 'dim'
  | 'underline'
  | 'number'
  | 'pulse'
  | 'label'

export interface DrawCommand {
  id: string
  type: DrawPrimitive
  x: number
  y: number
  width?: number
  height?: number
  x2?: number
  y2?: number
  label?: string
  color?: string
  duration?: number
  createdAt: number
}

export interface ThoughtPayload {
  observation: string
  reasoning: string
  action_preview: string
  duration?: number
}

export interface BuddyMovePayload {
  x: number
  y: number
  pointAt?: boolean
  expression?: BuddyState
  targetX?: number
  targetY?: number
}

export interface AskUserPayload {
  question: string
  choices?: string[]
  id?: string
}

export interface PermissionRequestPayload {
  action: string
  explanation: string
  target?: string
  id?: string
}

export interface SpeakPayload {
  text: string
  priority?: 'low' | 'normal' | 'high'
}

export interface UserProfile {
  preferredLanguage: string | null
  primaryInput: PrimaryInput
  behaviorNotes: string[]
  frequentApps: string[]
  onboarded: boolean
}

export interface ActivityEntry {
  timestamp: number
  app: string
  action: string
}

export interface MemoryState {
  recentActivity: {
    entries: ActivityEntry[]
  }
  userProfile: UserProfile
  toolMemory: ToolMemoryEntry[]
  currentGoal: {
    goal: string | null
    progress: string | null
    setAt: number | null
  }
  permissionLevel: PermissionLevel
  paused: boolean
}

export interface CaptureResult {
  screenshot: string
  width: number
  height: number
  activeWindowTitle: string
  activeApp: string
  cursorX: number
  cursorY: number
}

export type PlannerTrigger =
  | 'window_changed'
  | 'user_stuck'
  | 'user_help'
  | 'cooldown_elapsed'
  | 'permission_granted'
  | 'fallback_checkin'
  | 'manual'

export interface PlannerEvent {
  trigger: PlannerTrigger
  detail?: string
  timestamp: number
}

export const DEFAULT_MEMORY: MemoryState = {
  recentActivity: { entries: [] },
  userProfile: {
    preferredLanguage: null,
    primaryInput: null,
    behaviorNotes: [],
    frequentApps: [],
    onboarded: false
  },
  toolMemory: [],
  currentGoal: {
    goal: null,
    progress: null,
    setAt: null
  },
  permissionLevel: PermissionLevel.DRAW,
  paused: false
}
