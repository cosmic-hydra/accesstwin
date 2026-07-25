import type { BuddyMovePayload, BuddyState } from '../shared/types'

export class Buddy {
  private el: HTMLElement
  private pupils: NodeListOf<HTMLElement>
  private state: BuddyState = 'idle'
  private x = 0
  private y = 0
  private pointerEl: SVGElement | null

  constructor(el: HTMLElement) {
    this.el = el
    this.pupils = el.querySelectorAll('.pupil')
    this.pointerEl = el.querySelector('.buddy-pointer')

    // Default bottom-right
    this.x = window.innerWidth - 80
    this.y = window.innerHeight - 100
    this.applyPosition()

    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('resize', () => {
      this.x = Math.min(this.x, window.innerWidth - 60)
      this.y = Math.min(this.y, window.innerHeight - 60)
      this.applyPosition()
    })
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (this.state === 'idle' || this.state === 'observing' || this.state === 'waiting') {
      this.lookAt(e.clientX, e.clientY)
      if (this.state === 'idle') {
        // subtle observing while idle
      }
    }
  }

  lookAt(cx: number, cy: number): void {
    const rect = this.el.getBoundingClientRect()
    const ox = rect.left + rect.width / 2
    const oy = rect.top + rect.height / 2
    const dx = cx - ox
    const dy = cy - oy
    const dist = Math.hypot(dx, dy) || 1
    const max = 2.5
    const px = (dx / dist) * max
    const py = (dy / dist) * max
    this.pupils.forEach((p) => {
      p.style.transform = `translate(${px}px, ${py}px)`
    })
  }

  setState(state: BuddyState): void {
    this.el.classList.remove(
      'state-idle',
      'state-observing',
      'state-thinking',
      'state-pointing',
      'state-speaking',
      'state-waiting',
      'state-celebrating'
    )
    this.state = state
    this.el.classList.add(`state-${state}`)

    if (state === 'celebrating') {
      setTimeout(() => {
        if (this.state === 'celebrating') this.setState('idle')
      }, 900)
    }
  }

  getState(): BuddyState {
    return this.state
  }

  move(payload: BuddyMovePayload): void {
    this.x = Math.max(20, Math.min(window.innerWidth - 60, payload.x))
    this.y = Math.max(20, Math.min(window.innerHeight - 60, payload.y))
    this.applyPosition()

    if (payload.expression) {
      this.setState(payload.expression)
    } else if (payload.pointAt) {
      this.setState('pointing')
    }

    if (payload.pointAt && payload.targetX != null && payload.targetY != null) {
      this.pointToward(payload.targetX, payload.targetY)
      this.lookAt(payload.targetX, payload.targetY)
    }
  }

  private pointToward(tx: number, ty: number): void {
    if (!this.pointerEl) return
    const rect = this.el.getBoundingClientRect()
    const ox = rect.left + rect.width / 2
    const oy = rect.top + rect.height / 2
    const angle = Math.atan2(ty - oy, tx - ox) * (180 / Math.PI)
    this.pointerEl.style.transform = `rotate(${angle}deg) scaleX(1)`
    this.pointerEl.style.opacity = '1'
  }

  private applyPosition(): void {
    this.el.style.left = `${this.x}px`
    this.el.style.top = `${this.y}px`
  }

  getPosition(): { x: number; y: number } {
    return { x: this.x, y: this.y }
  }

  celebrate(): void {
    this.setState('celebrating')
  }

  destroy(): void {
    window.removeEventListener('mousemove', this.onMouseMove)
  }
}
