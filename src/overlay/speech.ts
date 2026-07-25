import type { SpeakPayload } from '../shared/types'

type Priority = 'low' | 'normal' | 'high'

interface Queued {
  text: string
  priority: Priority
}

export class SpeechEngine {
  private queue: Queued[] = []
  private speaking = false
  private onStart?: () => void
  private onEnd?: () => void

  constructor(hooks?: { onStart?: () => void; onEnd?: () => void }) {
    this.onStart = hooks?.onStart
    this.onEnd = hooks?.onEnd
  }

  speak(payload: SpeakPayload): void {
    const item: Queued = {
      text: payload.text,
      priority: payload.priority || 'normal'
    }

    if (item.priority === 'high' && this.speaking) {
      window.speechSynthesis.cancel()
      this.speaking = false
      this.queue = [item]
      this.pump()
      return
    }

    this.queue.push(item)
    this.queue.sort((a, b) => rank(b.priority) - rank(a.priority))
    this.pump()
  }

  private pump(): void {
    if (this.speaking || this.queue.length === 0) return
    if (!('speechSynthesis' in window)) {
      console.warn('[speech] SpeechSynthesis not available')
      this.queue = []
      this.onEnd?.()
      return
    }

    const next = this.queue.shift()!
    const utt = new SpeechSynthesisUtterance(next.text)
    utt.rate = 1.05
    utt.pitch = 1.05
    utt.volume = 1

    // Prefer a natural English voice if available
    const voices = window.speechSynthesis.getVoices()
    const preferred =
      voices.find((v) => v.lang.startsWith('en') && /natural|enhanced|premium/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith('en'))
    if (preferred) utt.voice = preferred

    utt.onstart = () => {
      this.speaking = true
      this.onStart?.()
    }
    utt.onend = () => {
      this.speaking = false
      this.onEnd?.()
      this.pump()
    }
    utt.onerror = () => {
      this.speaking = false
      this.onEnd?.()
      this.pump()
    }

    window.speechSynthesis.speak(utt)
  }

  stop(): void {
    window.speechSynthesis?.cancel()
    this.queue = []
    this.speaking = false
  }
}

function rank(p: Priority): number {
  if (p === 'high') return 3
  if (p === 'normal') return 2
  return 1
}
