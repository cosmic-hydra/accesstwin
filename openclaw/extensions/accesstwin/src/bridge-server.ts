/**
 * Lightweight local HTTP bridge so the Electron AccessTwin app can talk to
 * the OpenClaw main agent (and Hermes self-improve) without embedding the
 * full gateway client.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { URL } from "node:url";

export type BridgeState = {
  permissionLevel: number;
  paused: boolean;
  lastTrigger?: string;
  lastToolCalls?: string[];
  goal?: string | null;
};

export type BridgeHandlers = {
  onHelp?: (detail?: string) => Promise<unknown> | unknown;
  onDraw?: (payload: Record<string, unknown>) => Promise<unknown> | unknown;
  onThought?: (payload: Record<string, unknown>) => Promise<unknown> | unknown;
  onLearn?: (payload: Record<string, unknown>) => Promise<unknown> | unknown;
  getStatus?: () => BridgeState | Promise<BridgeState>;
  setPermission?: (level: number) => void | Promise<void>;
};

export class AccessTwinBridge {
  private server: Server | null = null;
  private handlers: BridgeHandlers = {};
  private state: BridgeState = {
    permissionLevel: 2,
    paused: false,
    goal: null
  };

  constructor(private readonly port: number) {}

  setHandlers(handlers: BridgeHandlers): void {
    this.handlers = handlers;
  }

  updateState(partial: Partial<BridgeState>): void {
    this.state = { ...this.state, ...partial };
  }

  getState(): BridgeState {
    return this.state;
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.server = createServer((req, res) => {
      void this.handle(req, res);
    });
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(this.port, "127.0.0.1", () => resolve());
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => {
      this.server!.close(() => resolve());
    });
    this.server = null;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      const url = new URL(req.url || "/", `http://127.0.0.1:${this.port}`);
      const path = url.pathname;

      if (req.method === "GET" && path === "/health") {
        return json(res, 200, { ok: true, service: "accesstwin-bridge" });
      }

      if (req.method === "GET" && path === "/status") {
        const status = (await this.handlers.getStatus?.()) ?? this.state;
        return json(res, 200, status);
      }

      if (req.method === "POST") {
        const body = await readJson(req);

        if (path === "/help") {
          const result = await this.handlers.onHelp?.(String(body.detail ?? "user_help"));
          this.updateState({ lastTrigger: "user_help" });
          return json(res, 200, { ok: true, result });
        }

        if (path === "/draw") {
          const result = await this.handlers.onDraw?.(body);
          return json(res, 200, { ok: true, result });
        }

        if (path === "/thought") {
          const result = await this.handlers.onThought?.(body);
          return json(res, 200, { ok: true, result });
        }

        if (path === "/permission") {
          const level = Number(body.level ?? 2);
          await this.handlers.setPermission?.(level);
          this.updateState({ permissionLevel: level });
          return json(res, 200, { ok: true, permissionLevel: level });
        }

        if (path === "/learn") {
          const result = await this.handlers.onLearn?.(body);
          return json(res, 200, { ok: true, result });
        }

        if (path === "/event") {
          // Overlay reports planner events to OpenClaw main agent surface
          this.updateState({
            lastTrigger: String(body.trigger ?? "event"),
            lastToolCalls: Array.isArray(body.tools) ? body.tools.map(String) : undefined,
            goal: body.goal != null ? String(body.goal) : this.state.goal
          });
          return json(res, 200, { ok: true });
        }
      }

      json(res, 404, { error: "not_found" });
    } catch (err) {
      json(res, 500, {
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }
}

function json(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.from(c)));
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}
