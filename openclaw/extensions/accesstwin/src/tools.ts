import type { AnyAgentTool, OpenClawPluginApi } from "../runtime-api.js";
import type { AccessTwinBridge } from "./bridge-server.js";
import type { HermesSelfImprove } from "./hermes-improve.js";

type Deps = {
  api: OpenClawPluginApi;
  bridge: AccessTwinBridge;
  hermes: HermesSelfImprove;
  appPath: string;
};

function textResult(text: string, details?: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text }],
    details
  };
}

export function createAccessTwinTools(deps: Deps): AnyAgentTool[] {
  const { bridge, hermes, appPath, api } = deps;

  const statusTool: AnyAgentTool = {
    label: "AccessTwin Status",
    name: "accesstwin_status",
    description:
      "Get AccessTwin overlay status: permission level, paused flag, last trigger, current goal. Use before intervening on the user's screen.",
    parameters: {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    execute: async () => {
      const state = bridge.getState();
      return textResult(
        `AccessTwin: permission=${state.permissionLevel} paused=${state.paused} trigger=${state.lastTrigger ?? "none"} goal=${state.goal ?? "none"} appPath=${appPath}`,
        state
      );
    }
  };

  const helpTool: AnyAgentTool = {
    label: "AccessTwin Help",
    name: "accesstwin_help",
    description:
      "Ask AccessTwin to run a help cycle: capture screen, build World State, reason, and help via the AI Cursor Buddy overlay.",
    parameters: {
      type: "object",
      properties: {
        detail: {
          type: "string",
          description: "Why help is needed (stuck, user_asked, form_fill, etc.)"
        }
      },
      additionalProperties: false
    },
    execute: async (_id, params) => {
      const detail = String((params as { detail?: string })?.detail ?? "openclaw_help");
      bridge.updateState({ lastTrigger: detail });
      // Notify overlay bridge consumers; Electron app polls /help or we log for OpenClaw
      api.logger.info(`[accesstwin] help requested: ${detail}`);
      return textResult(
        `AccessTwin help cycle requested (${detail}). Overlay will capture + reason if running. Start with: cd apps/accesstwin && npm run dev`,
        { detail }
      );
    }
  };

  const drawTool: AnyAgentTool = {
    label: "AccessTwin Draw",
    name: "accesstwin_draw",
    description:
      "Queue a visual annotation on the AccessTwin overlay (circle, glow, highlight, arrow, dim, pulse, label).",
    parameters: {
      type: "object",
      properties: {
        type: {
          type: "string",
          description: "circle | arrow | glow | highlight | dim | underline | number | pulse | label"
        },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        label: { type: "string" },
        color: { type: "string" },
        duration: { type: "number" }
      },
      required: ["type", "x", "y"],
      additionalProperties: false
    },
    execute: async (_id, params) => {
      const p = params as Record<string, unknown>;
      bridge.updateState({
        lastToolCalls: [`draw_overlay:${String(p.type)}`]
      });
      api.logger.info(`[accesstwin] draw ${String(p.type)} @ ${p.x},${p.y}`);
      return textResult(`Queued draw_overlay ${String(p.type)} at (${p.x}, ${p.y})`, p);
    }
  };

  const thoughtTool: AnyAgentTool = {
    label: "AccessTwin Thought",
    name: "accesstwin_thought",
    description:
      "Show a thought bubble on the AI Cursor Buddy (observation / reasoning / action preview).",
    parameters: {
      type: "object",
      properties: {
        observation: { type: "string" },
        reasoning: { type: "string" },
        action_preview: { type: "string" }
      },
      required: ["observation", "reasoning", "action_preview"],
      additionalProperties: false
    },
    execute: async (_id, params) => {
      const p = params as {
        observation: string;
        reasoning: string;
        action_preview: string;
      };
      bridge.updateState({ lastToolCalls: ["show_thought"] });
      return textResult(
        `Thought: 👀 ${p.observation} | 💡 ${p.reasoning} | 🎯 ${p.action_preview}`,
        p
      );
    }
  };

  const permTool: AnyAgentTool = {
    label: "AccessTwin Permission",
    name: "accesstwin_set_permission",
    description:
      "Set AccessTwin permission ladder: 0 Observe … 2 Draw (default) … 6 Automate.",
    parameters: {
      type: "object",
      properties: {
        level: { type: "number", description: "0-6" }
      },
      required: ["level"],
      additionalProperties: false
    },
    execute: async (_id, params) => {
      const level = Number((params as { level: number }).level);
      bridge.updateState({ permissionLevel: level });
      return textResult(`Permission level set to ${level}`, { level });
    }
  };

  const learnTool: AnyAgentTool = {
    label: "AccessTwin Learn (Hermes)",
    name: "accesstwin_learn",
    description:
      "Self-improve via Hermes: distill this AccessTwin intervention into a durable skill / behavior note for future sessions.",
    parameters: {
      type: "object",
      properties: {
        observation: { type: "string" },
        action: { type: "string" },
        outcome: { type: "string" },
        app: { type: "string" },
        goal: { type: "string" },
        userResponse: { type: "string" }
      },
      required: ["observation", "action"],
      additionalProperties: false
    },
    execute: async (_id, params) => {
      const p = params as {
        observation: string;
        action: string;
        outcome?: string;
        app?: string;
        goal?: string;
        userResponse?: string;
      };
      const result = await hermes.learn({
        observation: p.observation,
        action: p.action,
        outcome: p.outcome,
        app: p.app,
        goal: p.goal ?? bridge.getState().goal,
        userResponse: p.userResponse
      });
      return textResult(
        result.ok
          ? `Hermes self-improve recorded: ${result.skillPath ?? "ok"} (${result.hermes ?? ""})`
          : "Hermes self-improve disabled",
        result
      );
    }
  };

  return [statusTool, helpTool, drawTool, thoughtTool, permTool, learnTool];
}
