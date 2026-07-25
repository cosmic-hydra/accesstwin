import type { ThoughtPayload } from '../shared/types'
import type { Buddy } from './buddy'

export class ThoughtBubble {
  private el: HTMLElement
  private obs: HTMLElement
  private reason: HTMLElement
  private action: HTMLElement
  private hideTimer: ReturnType<typeof setTimeout> | null = null
  private buddy: Buddy

  constructor(el: HTMLElement, buddy: Buddy) {
    this.el = el
    this.buddy = buddy
    this.obs = el.querySelector('.observation')!
    this.reason = el.querySelector('.reasoning')!
    this.action = el.querySelector('.action')!
  }

  show(payload: ThoughtPayload): void {
    this.obs.textContent = `👀 ${payload.observation}`
    this.reason.textContent = `💡 ${payload.reasoning}`
    this.action.textContent = `🎯 ${payload.action_preview}`

    this.positionNearBuddy()
    this.el.classList.remove('hidden')

    if (this.hideTimer) clearTimeout(this.hideTimer)
    const dur = payload.duration ?? 10000
    this.hideTimer = setTimeout(() => this.hide(), dur)
  }

  hide(): void {
    this.el.classList.add('hidden')
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
  }

  private positionNearBuddy(): void {
    const { x, y } = this.buddy.getPosition()
    // Prefer above-left of buddy
    let left = x - 280
    let top = y - 130
    if (left < 12) left = x + 56
    if (top < 12) top = y + 56
    if (left + 320 > window.innerWidth) left = window.innerWidth - 340
    this.el.style.left = `${left}px`
    this.el.style.top = `${top}px`
  }
}
