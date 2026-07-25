/**
 * Local Hermes self-improvement client (standalone path).
 * Prefer OpenClaw bridge /learn when available; this writes skill drafts
 * into memory/hermes-skills for Hermes Agent to ingest.
 */
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'

export function learnLocally(event: {
  observation: string
  action: string
  outcome?: string
  app?: string
  goal?: string | null
}): string {
  const dir = join(app.getPath('userData'), 'memory', 'hermes-skills')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const ts = Date.now()
  const slug = `${(event.app || 'app').replace(/\W+/g, '-')}-${ts}`
  const path = join(dir, `${slug}.md`)
  const md = `---
name: accesstwin-${slug}
source: accesstwin-standalone
created: ${new Date(ts).toISOString()}
---

# Learned procedure

## Observation
${event.observation}

## Action
${event.action}

## Outcome
${event.outcome ?? 'n/a'}

## Goal
${event.goal ?? 'n/a'}
`
  writeFileSync(path, md, 'utf8')
  appendFileSync(
    join(dir, 'learn-journal.jsonl'),
    JSON.stringify({ ...event, timestamp: ts, path }) + '\n'
  )
  return path
}
