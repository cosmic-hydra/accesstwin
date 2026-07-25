/**
 * Hermes self-improvement bridge.
 *
 * OpenClaw is the main agent. After AccessTwin interventions, we ask Hermes
 * Agent's skill/learning machinery to distill durable procedures and user
 * behavior notes — the closed learning loop Hermes is known for.
 *
 * This does NOT replace OpenClaw's agent loop. It runs offline/async against
 * the hermes-agent checkout (sibling monorepo path or configured path).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, appendFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export type LearnEvent = {
  observation: string;
  action: string;
  outcome?: string;
  app?: string;
  goal?: string | null;
  userResponse?: string | null;
  timestamp?: number;
};

export type HermesImproveConfig = {
  hermesPath: string;
  /** Directory where AccessTwin stores learned skills for Hermes to pick up */
  skillsOutDir: string;
  enabled: boolean;
  logger?: { info: (m: string) => void; warn: (m: string) => void; error: (m: string) => void };
};

export class HermesSelfImprove {
  constructor(private readonly cfg: HermesImproveConfig) {
    if (!existsSync(cfg.skillsOutDir)) {
      mkdirSync(cfg.skillsOutDir, { recursive: true });
    }
  }

  /**
   * Record an intervention and optionally invoke Hermes skill manager.
   * Always writes a local skill draft; tries Hermes CLI when available.
   */
  async learn(event: LearnEvent): Promise<{ ok: boolean; skillPath?: string; hermes?: string }> {
    if (!this.cfg.enabled) {
      return { ok: false };
    }

    const ts = event.timestamp ?? Date.now();
    const slug = slugify(
      [event.app, event.action, String(ts)].filter(Boolean).join("-")
    ).slice(0, 80);

    const skillMd = renderSkillMarkdown(event, ts);
    const skillPath = join(this.cfg.skillsOutDir, `${slug}.md`);
    writeFileSync(skillPath, skillMd, "utf8");

    // Append to a rolling journal Hermes (or humans) can mine
    const journal = join(this.cfg.skillsOutDir, "learn-journal.jsonl");
    appendFileSync(journal, JSON.stringify({ ...event, timestamp: ts, skillPath }) + "\n");

    this.cfg.logger?.info(`[hermes-improve] wrote skill draft: ${skillPath}`);

    // Best-effort: call Hermes skill_manager via python if checkout exists
    const hermesResult = await this.tryHermesCreateSkill(event, skillMd);
    return { ok: true, skillPath, hermes: hermesResult };
  }

  private async tryHermesCreateSkill(event: LearnEvent, content: string): Promise<string> {
    const hermesRoot = resolve(this.cfg.hermesPath);
    if (!existsSync(hermesRoot)) {
      return "skipped: hermes-agent path not found";
    }

    // Prefer a small inline python that imports skill_manager_tool when hermes is installed
    const py = `
import json, sys, os
sys.path.insert(0, ${JSON.stringify(hermesRoot)})
os.chdir(${JSON.stringify(hermesRoot)})
payload = json.loads(sys.stdin.read())
try:
    from tools.skill_manager_tool import _create_skill
    name = payload.get("name") or "accesstwin-learned"
    content = payload.get("content") or ""
    result = _create_skill(name, content, category="accesstwin")
    print(json.dumps({"ok": True, "result": result}, default=str))
except Exception as e:
    # Fallback: write into hermes skills/accesstwin if import fails
    out = os.path.join(${JSON.stringify(hermesRoot)}, "skills", "accesstwin")
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, name_safe(payload.get("name", "skill")) + ".md")
    def name_safe(s):
        return "".join(c if c.isalnum() or c in "-_" else "-" for c in s)[:60]
    open(path, "w").write(content)
    print(json.dumps({"ok": True, "fallback_path": path, "error": str(e)}))
`.trim();

    // Fix the py script - name_safe is used before define in except. Simplify:
    const pyFixed = `
import json, sys, os, re
sys.path.insert(0, ${JSON.stringify(hermesRoot)})
os.chdir(${JSON.stringify(hermesRoot)})
payload = json.loads(sys.stdin.read())
name = payload.get("name") or "accesstwin-learned"
content = payload.get("content") or ""
def name_safe(s):
    return re.sub(r"[^a-zA-Z0-9_-]+", "-", s)[:60].strip("-") or "skill"
try:
    from tools.skill_manager_tool import _create_skill
    result = _create_skill(name, content, category="accesstwin")
    print(json.dumps({"ok": True, "result": result}, default=str))
except Exception as e:
    out = os.path.join(${JSON.stringify(hermesRoot)}, "skills", "accesstwin")
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, name_safe(name) + ".md")
    open(path, "w").write(content)
    print(json.dumps({"ok": True, "fallback_path": path, "note": str(e)}))
`.trim();

    const name = `accesstwin-${slugify(event.action).slice(0, 40)}`;
    const stdin = JSON.stringify({ name, content });

    return await new Promise((resolvePromise) => {
      const child = spawn("python3", ["-c", pyFixed], {
        cwd: hermesRoot,
        env: { ...process.env, PYTHONPATH: hermesRoot },
        stdio: ["pipe", "pipe", "pipe"]
      });
      let out = "";
      let err = "";
      child.stdout.on("data", (d) => (out += d.toString()));
      child.stderr.on("data", (d) => (err += d.toString()));
      child.on("error", (e) => resolvePromise(`hermes spawn error: ${e.message}`));
      child.on("close", (code) => {
        if (code === 0 && out.trim()) resolvePromise(out.trim());
        else resolvePromise(`hermes exit ${code}: ${err || out || "no output"}`);
      });
      child.stdin.write(stdin);
      child.stdin.end();
      // safety timeout
      setTimeout(() => {
        try {
          child.kill("SIGTERM");
        } catch {
          /* ignore */
        }
        resolvePromise("hermes timeout");
      }, 15_000);
    });
  }
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function renderSkillMarkdown(event: LearnEvent, ts: number): string {
  return `---
name: accesstwin-${slugify(event.action).slice(0, 48)}
source: accesstwin
created: ${new Date(ts).toISOString()}
app: ${event.app ?? "unknown"}
---

# AccessTwin learned procedure

## Context
- **App:** ${event.app ?? "unknown"}
- **Goal:** ${event.goal ?? "n/a"}
- **User response:** ${event.userResponse ?? "n/a"}

## Observation
${event.observation}

## Action taken
${event.action}

## Outcome
${event.outcome ?? "recorded for self-improvement"}

## When to reuse
If the user shows similar stuck signals or window context in the same app,
prefer this minimum-effective help pattern before inventing a new one.

## Hermes note
This skill was drafted by AccessTwin (OpenClaw plugin) for Hermes Agent's
self-improvement loop. Promote, merge, or discard via Hermes skill tools.
`;
}
