/**
 * AccessTwin OpenClaw plugin
 *
 * Architecture:
 *   OpenClaw  = main agent (this plugin registers tools into the agent loop)
 *   AccessTwin = screen overlay app at apps/accesstwin (AI Cursor Buddy)
 *   Hermes    = self-improvement loop (skill distillation after interventions)
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { definePluginEntry, type OpenClawPluginApi } from "./runtime-api.js";
import { AccessTwinBridge } from "./src/bridge-server.js";
import { HermesSelfImprove } from "./src/hermes-improve.js";
import { createAccessTwinTools } from "./src/tools.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

type PluginConfig = {
  appPath?: string;
  hermesPath?: string;
  gatewayPort?: number;
  autoStartOverlay?: boolean;
  enableHermesImprove?: boolean;
};

function resolveDefaultAppPath(): string {
  // extensions/accesstwin -> apps/accesstwin
  const candidate = resolve(__dirname, "../../apps/accesstwin");
  return existsSync(candidate) ? candidate : resolve(process.cwd(), "apps/accesstwin");
}

function resolveDefaultHermesPath(): string {
  // monorepo: openclaw/../hermes-agent
  const candidate = resolve(__dirname, "../../../hermes-agent");
  if (existsSync(candidate)) return candidate;
  return resolve(process.cwd(), "../hermes-agent");
}

export default definePluginEntry({
  id: "accesstwin",
  name: "AccessTwin",
  description:
    "Adaptive AI Operating Layer — OpenClaw main agent tools + Electron overlay + Hermes self-improve",
  register(api: OpenClawPluginApi) {
    const cfg = (api.pluginConfig ?? {}) as PluginConfig;
    const port = cfg.gatewayPort ?? 18789;
    const appPath = cfg.appPath ? resolve(cfg.appPath) : resolveDefaultAppPath();
    const hermesPath = cfg.hermesPath ? resolve(cfg.hermesPath) : resolveDefaultHermesPath();
    const enableHermes = cfg.enableHermesImprove !== false;

    const bridge = new AccessTwinBridge(port);
    const skillsOut = join(appPath, "memory", "hermes-skills");
    const hermes = new HermesSelfImprove({
      hermesPath,
      skillsOutDir: skillsOut,
      enabled: enableHermes,
      logger: {
        info: (m) => api.logger.info(m),
        warn: (m) => api.logger.warn(m),
        error: (m) => api.logger.error(m)
      }
    });

    bridge.setHandlers({
      getStatus: () => bridge.getState(),
      setPermission: (level) => bridge.updateState({ permissionLevel: level }),
      onHelp: (detail) => {
        api.logger.info(`[accesstwin] bridge help: ${detail}`);
        return { accepted: true, detail };
      },
      onLearn: async (payload) => {
        return hermes.learn({
          observation: String(payload.observation ?? ""),
          action: String(payload.action ?? ""),
          outcome: payload.outcome != null ? String(payload.outcome) : undefined,
          app: payload.app != null ? String(payload.app) : undefined,
          goal: payload.goal != null ? String(payload.goal) : null,
          userResponse: payload.userResponse != null ? String(payload.userResponse) : null
        });
      }
    });

    void bridge
      .start()
      .then(() => api.logger.info(`[accesstwin] bridge listening on 127.0.0.1:${port}`))
      .catch((err: unknown) =>
        api.logger.warn(
          `[accesstwin] bridge failed to start: ${err instanceof Error ? err.message : String(err)}`
        )
      );

    for (const tool of createAccessTwinTools({ api, bridge, hermes, appPath })) {
      api.registerTool(tool, { optional: true });
    }

    api.logger.info(
      `[accesstwin] registered — OpenClaw main agent | app=${appPath} | hermes=${hermesPath} | improve=${enableHermes}`
    );

    if (cfg.autoStartOverlay) {
      api.logger.info(
        "[accesstwin] autoStartOverlay is set — start overlay with: cd apps/accesstwin && npm run dev"
      );
    }
  }
});
