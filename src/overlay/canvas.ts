import type { DrawCommand } from '../shared/types'

export class DrawingEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private commands: DrawCommand[] = []
  private raf = 0
  private dashOffset = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable')
    this.ctx = ctx
    this.resize()
    window.addEventListener('resize', () => this.resize())
    this.loop()
  }

  private resize(): void {
    this.canvas.width = window.innerWidth * devicePixelRatio
    this.canvas.height = window.innerHeight * devicePixelRatio
    this.canvas.style.width = `${window.innerWidth}px`
    this.canvas.style.height = `${window.innerHeight}px`
    this.ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
  }

  add(cmd: DrawCommand): void {
    this.commands.push(cmd)
  }

  clear(): void {
    this.commands = []
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop)
    this.dashOffset = (this.dashOffset + 0.8) % 40
    const now = Date.now()
    this.commands = this.commands.filter((c) => {
      const dur = c.duration ?? 8000
      return now - c.createdAt < dur
    })
    this.render(now)
  }

  private alphaFor(cmd: DrawCommand, now: number): number {
    const dur = cmd.duration ?? 8000
    const age = now - cmd.createdAt
    const fadeIn = 250
    const fadeOut = 400
    if (age < fadeIn) return age / fadeIn
    if (age > dur - fadeOut) return Math.max(0, (dur - age) / fadeOut)
    return 1
  }

  private render(now: number): void {
    const { ctx, canvas } = this
    const w = canvas.width / devicePixelRatio
    const h = canvas.height / devicePixelRatio
    ctx.clearRect(0, 0, w, h)

    // Dim layers first (spotlight cutouts)
    for (const cmd of this.commands) {
      if (cmd.type !== 'dim') continue
      const a = this.alphaFor(cmd, now)
      ctx.save()
      ctx.globalAlpha = 0.55 * a
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, w, h)
      const rw = cmd.width ?? 160
      const rh = cmd.height ?? 160
      ctx.globalCompositeOperation = 'destination-out'
      ctx.beginPath()
      ctx.roundRect(cmd.x - rw / 2, cmd.y - rh / 2, rw, rh, 12)
      ctx.fill()
      ctx.restore()
    }

    for (const cmd of this.commands) {
      if (cmd.type === 'dim') continue
      const a = this.alphaFor(cmd, now)
      ctx.save()
      ctx.globalAlpha = a
      const color = cmd.color || '#22d3ee'

      switch (cmd.type) {
        case 'circle': {
          const r = (cmd.width ?? 60) / 2
          ctx.strokeStyle = color
          ctx.lineWidth = 3
          ctx.shadowColor = color
          ctx.shadowBlur = 16
          ctx.beginPath()
          ctx.arc(cmd.x, cmd.y, r, 0, Math.PI * 2)
          ctx.stroke()
          break
        }
        case 'arrow': {
          const x2 = cmd.x2 ?? cmd.x + 80
          const y2 = cmd.y2 ?? cmd.y
          ctx.strokeStyle = color
          ctx.fillStyle = color
          ctx.lineWidth = 3
          ctx.setLineDash([10, 8])
          ctx.lineDashOffset = -this.dashOffset
          ctx.shadowColor = color
          ctx.shadowBlur = 8
          ctx.beginPath()
          ctx.moveTo(cmd.x, cmd.y)
          ctx.lineTo(x2, y2)
          ctx.stroke()
          ctx.setLineDash([])
          // arrowhead
          const angle = Math.atan2(y2 - cmd.y, x2 - cmd.x)
          const head = 12
          ctx.beginPath()
          ctx.moveTo(x2, y2)
          ctx.lineTo(
            x2 - head * Math.cos(angle - 0.4),
            y2 - head * Math.sin(angle - 0.4)
          )
          ctx.lineTo(
            x2 - head * Math.cos(angle + 0.4),
            y2 - head * Math.sin(angle + 0.4)
          )
          ctx.closePath()
          ctx.fill()
          break
        }
        case 'glow': {
          const rw = cmd.width ?? 100
          const rh = cmd.height ?? 100
          const g = ctx.createRadialGradient(cmd.x, cmd.y, 4, cmd.x, cmd.y, Math.max(rw, rh) / 2)
          g.addColorStop(0, hexAlpha(color, 0.55))
          g.addColorStop(0.5, hexAlpha(color, 0.2))
          g.addColorStop(1, hexAlpha(color, 0))
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.ellipse(cmd.x, cmd.y, rw / 2, rh / 2, 0, 0, Math.PI * 2)
          ctx.fill()
          break
        }
        case 'highlight': {
          const rw = cmd.width ?? 120
          const rh = cmd.height ?? 40
          ctx.fillStyle = hexAlpha(color, 0.28)
          ctx.strokeStyle = color
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.roundRect(cmd.x - rw / 2, cmd.y - rh / 2, rw, rh, 8)
          ctx.fill()
          ctx.stroke()
          break
        }
        case 'underline': {
          const len = cmd.width ?? 100
          ctx.strokeStyle = color
          ctx.lineWidth = 4
          ctx.lineCap = 'round'
          ctx.shadowColor = color
          ctx.shadowBlur = 8
          ctx.beginPath()
          const y = cmd.y
          ctx.moveTo(cmd.x - len / 2, y)
          // slight wave
          const wave = Math.sin(now / 200) * 2
          ctx.quadraticCurveTo(cmd.x, y + 4 + wave, cmd.x + len / 2, y)
          ctx.stroke()
          break
        }
        case 'number': {
          const r = 16
          ctx.fillStyle = color
          ctx.shadowColor = color
          ctx.shadowBlur = 10
          ctx.beginPath()
          ctx.arc(cmd.x, cmd.y, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#0f172a'
          ctx.font = 'bold 14px system-ui'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.shadowBlur = 0
          ctx.fillText(cmd.label || '1', cmd.x, cmd.y + 1)
          break
        }
        case 'pulse': {
          const t = ((now - cmd.createdAt) % 1500) / 1500
          for (let i = 0; i < 3; i++) {
            const p = (t + i / 3) % 1
            ctx.strokeStyle = hexAlpha(color, 1 - p)
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.arc(cmd.x, cmd.y, 20 + p * 50, 0, Math.PI * 2)
            ctx.stroke()
          }
          break
        }
        case 'label': {
          const text = cmd.label || ''
          ctx.font = '600 13px system-ui'
          const metrics = ctx.measureText(text)
          const padX = 12
          const padY = 8
          const bw = metrics.width + padX * 2
          const bh = 28
          let lx = cmd.x
          let ly = cmd.y - 36
          if (lx + bw / 2 > w - 8) lx = w - 8 - bw / 2
          if (lx - bw / 2 < 8) lx = 8 + bw / 2
          if (ly < 8) ly = cmd.y + 36
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)'
          ctx.strokeStyle = color
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.roundRect(lx - bw / 2, ly - bh / 2, bw, bh, 8)
          ctx.fill()
          ctx.stroke()
          ctx.fillStyle = '#e2e8f0'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(text, lx, ly)
          break
        }
      }
      ctx.restore()
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.raf)
  }
}

function hexAlpha(color: string, a: number): string {
  if (color.startsWith('#') && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16)
    const g = parseInt(color.slice(3, 5), 16)
    const b = parseInt(color.slice(5, 7), 16)
    return `rgba(${r},${g},${b},${a})`
  }
  return color
}
