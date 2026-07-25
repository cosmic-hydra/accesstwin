import type { MemoryState, PermissionLevel } from '../shared/types'

const PERMISSION_DESCRIPTIONS: Record<number, string> = {
  0: 'Watch screen and learn silently',
  1: 'Show thought bubbles and suggestions',
  2: 'Draw highlights, arrows, and spotlights',
  3: 'Speak aloud via text-to-speech',
  4: 'Click UI elements for you',
  5: 'Type text into fields for you',
  6: 'Chain multi-step actions autonomously'
}

const PERMISSION_LABELS: Record<number, string> = {
  0: 'Observe',
  1: 'Suggest',
  2: 'Draw',
  3: 'Speak',
  4: 'Click',
  5: 'Type',
  6: 'Automate'
}

const api = window.accesstwin

const onboardingEl = document.getElementById('onboarding')!
const permissionsEl = document.getElementById('permissions')!
const slider = document.getElementById('perm-slider') as HTMLInputElement
const permDesc = document.getElementById('perm-desc')!
const levelBadge = document.getElementById('level-badge')!
const pauseToggle = document.getElementById('pause-toggle') as HTMLInputElement
const statusPill = document.getElementById('status-pill')!
const onboardText = document.getElementById('onboard-text') as HTMLInputElement

function applyState(state: MemoryState): void {
  if (state.userProfile.onboarded) {
    onboardingEl.classList.add('hidden')
    permissionsEl.classList.remove('hidden')
  } else {
    onboardingEl.classList.remove('hidden')
    permissionsEl.classList.add('hidden')
  }

  slider.value = String(state.permissionLevel)
  updatePermUI(state.permissionLevel)
  pauseToggle.checked = state.paused
}

function updatePermUI(level: number): void {
  permDesc.textContent = PERMISSION_DESCRIPTIONS[level] || ''
  levelBadge.textContent = PERMISSION_LABELS[level] || 'Draw'
}

async function finishOnboarding(primaryInput: string | null, language: string | null = null): Promise<void> {
  const state = await api.completeOnboarding?.({ primaryInput, language })
  if (state) applyState(state)
}

// Onboarding: detect preferred input from first action
document.querySelectorAll<HTMLButtonElement>('.big-choice').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = btn.dataset.input || 'mouse'
    void finishOnboarding(input, null)
  })
})

onboardText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const text = onboardText.value.trim()
    const lang = detectLanguage(text)
    void finishOnboarding('keyboard', lang)
  }
})

document.getElementById('onboard-mic')!.addEventListener('click', () => {
  void finishOnboarding('voice', null)
})

function detectLanguage(text: string): string | null {
  if (!text) return null
  // Extremely lightweight heuristic for demo
  if (/[\u0900-\u097F]/.test(text)) return 'hi'
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta'
  if (/[äöüß]/i.test(text)) return 'de'
  if (/[àâçéèêëîïôùûü]/i.test(text)) return 'fr'
  return 'en'
}

slider.addEventListener('input', () => {
  const level = Number(slider.value) as PermissionLevel
  updatePermUI(level)
})

slider.addEventListener('change', async () => {
  const level = Number(slider.value)
  const state = await api.setPermission?.(level)
  if (state) applyState(state)
})

pauseToggle.addEventListener('change', async () => {
  const state = await api.setPaused?.(pauseToggle.checked)
  if (state) applyState(state)
})

document.getElementById('btn-help')!.addEventListener('click', () => {
  api.triggerHelp?.()
  statusPill.textContent = 'helping'
})

document.getElementById('btn-nudge')!.addEventListener('click', () => {
  api.triggerReasoning?.()
  statusPill.textContent = 'thinking'
})

api.onStateUpdated?.(applyState)
api.onStatus?.((s) => {
  statusPill.textContent = s.status || 'idle'
})

void api.getState?.().then((state) => {
  if (state) applyState(state)
})
