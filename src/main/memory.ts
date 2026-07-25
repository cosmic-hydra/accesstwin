import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import {
  DEFAULT_MEMORY,
  MemoryState,
  PermissionLevel,
  ToolMemoryEntry,
  UserProfile,
  UserResponse
} from '../shared/types'

const MEMORY_DIR = (): string => join(app.getPath('userData'), 'memory')
const MEMORY_FILE = (): string => join(MEMORY_DIR(), 'state.json')

let state: MemoryState = structuredClone(DEFAULT_MEMORY)
let saveTimer: ReturnType<typeof setTimeout> | null = null

export function loadMemory(): MemoryState {
  try {
    const dir = MEMORY_DIR()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

    const file = MEMORY_FILE()
    if (existsSync(file)) {
      const raw = readFileSync(file, 'utf-8')
      state = { ...structuredClone(DEFAULT_MEMORY), ...JSON.parse(raw) }
    } else {
      state = structuredClone(DEFAULT_MEMORY)
      persist()
    }
  } catch (err) {
    console.error('[memory] Failed to load, using defaults:', err)
    state = structuredClone(DEFAULT_MEMORY)
  }
  return state
}

export function getMemory(): MemoryState {
  return state
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(persist, 200)
}

function persist(): void {
  try {
    const dir = MEMORY_DIR()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    writeFileSync(MEMORY_FILE(), JSON.stringify(state, null, 2), 'utf-8')
  } catch (err) {
    console.error('[memory] Failed to save:', err)
  }
}

export function addActivity(appName: string, action: string): void {
  state.recentActivity.entries.unshift({
    timestamp: Date.now(),
    app: appName,
    action
  })
  state.recentActivity.entries = state.recentActivity.entries.slice(0, 20)

  if (appName && !state.userProfile.frequentApps.includes(appName)) {
    state.userProfile.frequentApps = [appName, ...state.userProfile.frequentApps].slice(0, 10)
  }
  scheduleSave()
}

export function updateProfile(partial: Partial<UserProfile>): void {
  state.userProfile = { ...state.userProfile, ...partial }
  scheduleSave()
}

export function setGoal(goal: string | null, progress: string | null = null): void {
  state.currentGoal = {
    goal,
    progress,
    setAt: goal ? Date.now() : null
  }
  scheduleSave()
}

export function updateGoalProgress(progress: string): void {
  if (state.currentGoal.goal) {
    state.currentGoal.progress = progress
    scheduleSave()
  }
}

export function setPermissionLevel(level: PermissionLevel): void {
  state.permissionLevel = level
  scheduleSave()
}

export function setPaused(paused: boolean): void {
  state.paused = paused
  scheduleSave()
}

export function recordToolSuggestion(action: string): void {
  const existing = state.toolMemory.find((t) => t.action === action)
  if (existing) {
    existing.count += 1
    existing.timestamp = Date.now()
  } else {
    state.toolMemory.push({
      action,
      timestamp: Date.now(),
      userResponse: null,
      count: 1
    })
  }
  // Keep last 50
  state.toolMemory = state.toolMemory.slice(-50)
  scheduleSave()
}

export function recordToolResponse(action: string, response: UserResponse): void {
  const entry = state.toolMemory.find((t) => t.action === action)
  if (entry) {
    entry.userResponse = response
    entry.timestamp = Date.now()
  }
  scheduleSave()
}

/** Returns true if this action should be suppressed (ignored 2x or dismissed). */
export function shouldSuppress(action: string): boolean {
  const entry = state.toolMemory.find((t) => t.action === action)
  if (!entry) return false
  if (entry.userResponse === 'dismissed') return true
  if (entry.userResponse === 'ignored' && entry.count >= 2) return true
  return false
}

export function addBehaviorNote(note: string): void {
  if (!state.userProfile.behaviorNotes.includes(note)) {
    state.userProfile.behaviorNotes.push(note)
    state.userProfile.behaviorNotes = state.userProfile.behaviorNotes.slice(-20)
    scheduleSave()
  }
}

export function getToolMemory(): ToolMemoryEntry[] {
  return state.toolMemory
}

export function completeOnboarding(primaryInput: UserProfile['primaryInput'], language: string | null): void {
  state.userProfile.onboarded = true
  state.userProfile.primaryInput = primaryInput
  state.userProfile.preferredLanguage = language
  scheduleSave()
}

export function forceSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  persist()
}
