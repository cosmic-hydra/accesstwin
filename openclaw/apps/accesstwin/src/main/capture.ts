import { desktopCapturer, screen } from 'electron'
import type { CaptureResult } from '../shared/types'

let lastCursor = { x: 0, y: 0 }

export function updateCursorPosition(x: number, y: number): void {
  lastCursor = { x, y }
}

export function getCursorPosition(): { x: number; y: number } {
  return { ...lastCursor }
}

/**
 * Capture primary display as base64 JPEG (max ~1280px wide).
 * Also reports active window title when available via screen sources.
 */
export async function captureScreen(): Promise<CaptureResult> {
  const primary = screen.getPrimaryDisplay()
  const { width, height } = primary.size
  const scale = primary.scaleFactor

  // Target thumbnail ~1280px wide for Gemini vision efficiency
  const targetWidth = Math.min(1280, width)
  const targetHeight = Math.round((height / width) * targetWidth)

  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: {
      width: Math.round(targetWidth * Math.min(scale, 2)),
      height: Math.round(targetHeight * Math.min(scale, 2))
    },
    fetchWindowIcons: false
  })

  // Prefer primary screen source
  const screenSource =
    sources.find((s) => s.display_id === String(primary.id)) ||
    sources.find((s) => s.id.startsWith('screen:')) ||
    sources[0]

  if (!screenSource) {
    throw new Error('No screen source available — grant Screen Recording permission')
  }

  const jpeg = screenSource.thumbnail.toJPEG(70)
  const screenshot = jpeg.toString('base64')

  // Best-effort active window: first non-screen window source often is focused
  const windowSources = sources.filter((s) => s.id.startsWith('window:'))
  const activeWindow = windowSources[0]
  const windowTitle = activeWindow?.name || screenSource.name || 'Unknown'
  const activeApp = parseAppFromTitle(windowTitle)

  // Prefer system cursor if available via screen.getCursorScreenPoint
  let cursorX = lastCursor.x
  let cursorY = lastCursor.y
  try {
    const point = screen.getCursorScreenPoint()
    cursorX = point.x
    cursorY = point.y
    lastCursor = { x: cursorX, y: cursorY }
  } catch {
    // keep last known
  }

  return {
    screenshot,
    width: screenSource.thumbnail.getSize().width,
    height: screenSource.thumbnail.getSize().height,
    activeWindowTitle: windowTitle,
    activeApp,
    cursorX,
    cursorY
  }
}

function parseAppFromTitle(title: string): string {
  // Common patterns: "Document - Microsoft Word", "page — Google Chrome"
  const seps = [' — ', ' - ', ' | ', ' – ']
  for (const sep of seps) {
    if (title.includes(sep)) {
      const parts = title.split(sep)
      const last = parts[parts.length - 1]?.trim()
      if (last && last.length < 40) return last
    }
  }
  // Truncate long titles
  return title.length > 40 ? title.slice(0, 37) + '…' : title || 'Desktop'
}
