import type {
  AskUserPayload,
  BuddyMovePayload,
  BuddyState,
  DrawCommand,
  PermissionRequestPayload,
  SpeakPayload,
  ThoughtPayload
} from '../shared/types'
import { Buddy } from './buddy'
import { DrawingEngine } from './canvas'
import { SpeechEngine } from './speech'
import { ThoughtBubble } from './thought-bubble'

const api = window.accesstwin

const canvasEl = document.getElementById('draw-canvas') as HTMLCanvasElement
const buddyEl = document.getElementById('buddy') as HTMLElement
const thoughtEl = document.getElementById('thought-bubble') as HTMLElement
const promptEl = document.getElementById('prompt-card') as HTMLElement

const engine = new DrawingEngine(canvasEl)
const buddy = new Buddy(buddyEl)
const thought = new ThoughtBubble(thoughtEl, buddy)
const speech = new SpeechEngine({
  onStart: () => buddy.setState('speaking'),
  onEnd: () => {
    api.speechDone?.()
  }
})

// Click-through: enable interaction when hovering buddy / thought / prompts
function wireInteractive(el: HTMLElement): void {
  el.addEventListener('mouseenter', () => api.interactiveEnter?.())
  el.addEventListener('mouseleave', () => api.interactiveLeave?.())
}
wireInteractive(buddyEl)
wireInteractive(thoughtEl)
wireInteractive(promptEl)

// Track cursor for main process (throttled)
let lastCursorSend = 0
window.addEventListener('mousemove', (e) => {
  const now = Date.now()
  if (now - lastCursorSend > 100) {
    lastCursorSend = now
    api.cursorPosition?.({ x: e.screenX, y: e.screenY })
  }
})

// IPC listeners
api.onDraw?.((cmd: DrawCommand) => engine.add(cmd))
api.onClearDrawings?.(() => engine.clear())
api.onShowThought?.((p: ThoughtPayload) => {
  thought.show(p)
  buddy.setState('speaking')
})
api.onHideThought?.(() => thought.hide())
api.onMoveBuddy?.((p: BuddyMovePayload) => buddy.move(p))
api.onBuddyState?.((s: BuddyState) => buddy.setState(s))
api.onSpeak?.((p: SpeakPayload) => speech.speak(p))
api.onCelebrate?.(() => buddy.celebrate())

api.onAskUser?.((p: AskUserPayload) =>
  showPrompt(p.question, p.choices, (choice) => {
    api.userResponse?.({
      response: choice === '__dismiss' ? 'dismissed' : 'accepted',
      choice: choice === '__dismiss' ? undefined : choice
    })
    hidePrompt()
  })
)

api.onRequestPermission?.((p: PermissionRequestPayload) => {
  showPrompt(
    `${p.explanation}\n\nAllow: ${p.action}${p.target ? ` → ${p.target}` : ''}?`,
    ['Yes, do it', 'No thanks'],
    (choice) => {
      const accepted = choice.startsWith('Yes')
      api.permissionResponse?.({
        accepted,
        action: p.action
      })
      hidePrompt()
      if (accepted) buddy.celebrate()
    }
  )
  buddy.setState('waiting')
})

function showPrompt(
  text: string,
  choices: string[] | undefined,
  onChoice: (choice: string) => void
): void {
  const textEl = promptEl.querySelector('.prompt-text') as HTMLElement
  const choicesEl = promptEl.querySelector('.prompt-choices') as HTMLElement
  textEl.textContent = text
  choicesEl.innerHTML = ''

  const opts = choices?.length ? choices : ['OK', 'Dismiss']
  opts.forEach((c, i) => {
    const btn = document.createElement('button')
    btn.textContent = c
    if (i === opts.length - 1 && /no|dismiss|cancel/i.test(c)) {
      btn.classList.add('secondary')
    }
    btn.addEventListener('click', () => onChoice(c))
    choicesEl.appendChild(btn)
  })

  promptEl.classList.remove('hidden')
  api.interactiveEnter?.()
}

function hidePrompt(): void {
  promptEl.classList.add('hidden')
  api.interactiveLeave?.()
}

// Double-click buddy = help
buddyEl.addEventListener('dblclick', () => {
  api.helpRequested?.()
  buddy.setState('thinking')
})

console.log('[overlay] AccessTwin overlay ready')
