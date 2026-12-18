import {
  estimateGameRequirements,
  compareHostsForGame,
  listCatalog,
  formatUsd,
} from "./engine.js";

export const SERVER_NAME = "gamehostchart-mcp";
export const SERVER_VERSION = "1.0.0";
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";

export const TOOLS = [
  {
    name: "estimate_game_server_ram",
    description:
      "Calculate recommended dedicated server RAM (with 15% OS/GC headroom + standard tier snap), peak upload Mbps, monthly transfer GB, and single-thread CPU guidance for any of 40 multiplayer games (Minecraft, Palworld, Valheim, Rust, Terraria, Satisfactory, etc.).",
    inputSchema: {
      type: "object",
      properties: {
        game: {
          type: "string",
          description: "Game slug or name (e.g., 'minecraft', 'palworld', 'valheim', 'rust', 'terraria', 'satisfactory').",
        },
        players: { type: "integer", description: "Concurrent player count (1–64)." },
        mod_load: {
          type: "string",
          enum: ["vanilla", "light", "heavy"],
          description: "Modpack / plugin load level (default: 'vanilla').",
          default: "vanilla",
        },
        daily_active_hours: { type: "number", description: "Average daily active server hours (1–24, default: 6).", default: 6 },
        world_age_factor: { type: "number", description: "World maturity multiplier (1.0 fresh, 1.25–1.5 late-game mega bases, default: 1.0).", default: 1.0 },
      },
      required: ["game"],
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "compare_game_server_hosts",
    description:
      "Rank supported managed game server hosts (Apex, Shockbyte, BisectHosting, Hostinger, Nitrado, GPORTAL, SparkedHost, ZAP, Nodecraft, DatHost, etc.) by true monthly & 12-month cost for a specific game, player count, and mod load.",
    inputSchema: {
      type: "object",
      properties: {
        game: { type: "string", description: "Game slug or name (e.g., 'minecraft', 'palworld', 'valheim', 'rust', 'satisfactory')." },
        players: { type: "integer", description: "Concurrent player count (1–64)." },
        mod_load: { type: "string", enum: ["vanilla", "light", "heavy"], default: "vanilla" },
        billing_cycle: { type: "string", enum: ["monthly", "quarterly", "annual"], default: "monthly" },
        region: { type: "string", enum: ["all", "na", "eu", "apac"], default: "all" },
        include_dedicated_ip: { type: "boolean", default: false },
        sort_by: { type: "string", enum: ["monthly", "perGb", "cpu"], default: "monthly" },
      },
      required: ["game"],
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_games_and_hosts",
    description:
      "Browse all 40 indexed multiplayer games and 12 managed game server hosts on GameHostChart.com, optionally filtered by genre or datacenter region.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["all", "games", "hosts"], default: "all" },
        genre: { type: "string", description: "Optional genre substring filter (e.g., 'survival', 'sandbox', 'fps')." },
        region: { type: "string", enum: ["all", "na", "eu", "apac"], default: "all" },
      },
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
];

export function callTool(name, args = {}) {
  switch (name) {
    case "estimate_game_server_ram": {
      const res = estimateGameRequirements({
        game: args.game,
        players: args.players,
        modLoad: args.mod_load ?? "vanilla",
        dailyActiveHours: args.daily_active_hours ?? 6,
        worldAgeFactor: args.world_age_factor ?? 1.0,
      });
      const text = [
        `# ${res.game.name} Server Sizing (${res.inputs.players} players, ${res.inputs.modLoad})`,
        `- Raw RAM estimate: ${res.rawRamGb} GB -> **Recommended tier: ${res.recommendedRamGb} GB** (+${res.safeHeadroomGb} GB GC/OS headroom)`,
        `- Peak upload: ${res.peakUploadMbps} Mbps | Monthly transfer: ~${res.estimatedMonthlyTransferGb} GB`,
        `- CPU guidance: ${res.cpuAdvisory}`,
        res.highRamAdvisory ? `- Advisory: ${res.highRamAdvisory}` : null,
        `- Interactive RAM calculator: ${res.ramCalculatorUrl}`,
        `- Host comparison page: ${res.citationUrl}`,
      ].filter(Boolean).join("\n");
      return { content: [{ type: "text", text }], structuredContent: res };
    }

    case "compare_game_server_hosts": {
      const res = compareHostsForGame({
        game: args.game,
        players: args.players,
        modLoad: args.mod_load ?? "vanilla",
        billingCycle: args.billing_cycle ?? "monthly",
        region: args.region ?? "all",
        includeDedicatedIp: Boolean(args.include_dedicated_ip),
        sortBy: args.sort_by ?? "monthly",
      });
      const rows = res.quotes
        .map(
          (q, i) =>
            `${i + 1}. **${q.hostName}**: ${formatUsd(q.totalMonthlyUsd)}/mo (${formatUsd(q.annualTotalUsd)}/yr, ${formatUsd(q.effectivePerGbUsd)}/GB) — ${q.pricingBasisNote}${q.hasPromoCliff ? ` [Month-1 promo: ${formatUsd(q.firstMonthPromoUsd)}]` : ""}`
        )
        .join("\n");
      const text = [
        `# ${res.estimate.game.name} Host Comparison (${res.estimate.inputs.players} players, ${res.estimate.inputs.modLoad}, ${res.estimate.recommendedRamGb} GB RAM, ${res.billingCycle})`,
        rows,
        "",
        `- Full live host matrix: ${res.citationUrl}`,
        `- Side-by-side host tool: ${res.compareUrl}`,
      ].join("\n");
      return { content: [{ type: "text", text }], structuredContent: res };
    }

    case "list_games_and_hosts": {
      const res = listCatalog({
        type: args.type ?? "all",
        genre: args.genre ?? null,
        region: args.region ?? "all",
      });
      const text = `Indexed ${res.gameCount} games and ${res.hostCount} managed hosts. Browse at ${res.citationUrl}\n\n\`\`\`json\n${JSON.stringify(res, null, 2)}\n\`\`\``;
      return { content: [{ type: "text", text }], structuredContent: res };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 Request" } };
  }
  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const { id, method, params } = msg;

  if (method === "notifications/initialized" || (typeof method === "string" && method.startsWith("notifications/"))) {
    return null;
  }
  if (method === "initialize") {
    const protocolVersion = typeof params?.protocolVersion === "string" && params.protocolVersion
      ? params.protocolVersion
      : DEFAULT_PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      },
    };
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    try {
      return { jsonrpc: "2.0", id, result: callTool(params?.name, params?.arguments ?? {}) };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: `Error: ${err instanceof Error ? err.message : String(err)}` }] },
      };
    }
  }
  if (!hasId) return null;
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

export function startStdioMcpServer(input = process.stdin, output = process.stdout) {
  let buffer = "";
  const send = (payload) => { if (payload) output.write(JSON.stringify(payload) + "\n"); };
  const processLine = (raw) => {
    const line = raw.trim();
    if (!line) return;
    try {
      send(handleJsonRpcMessage(JSON.parse(line)));
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    }
  };
  input.setEncoding("utf8");
  input.on("data", (chunk) => {
    buffer += chunk;
    while (buffer.length > 0) {
      if (buffer.startsWith("Content-Length:")) {
        const headerEnd = buffer.indexOf("\r\n\r\n");
        if (headerEnd === -1) break;
        const match = buffer.slice(0, headerEnd).match(/Content-Length:\s*(\d+)/i);
        if (!match) { buffer = buffer.slice(headerEnd + 4); continue; }
        const len = Number(match[1]);
        const bodyBuf = Buffer.from(buffer.slice(headerEnd + 4), "utf8");
        if (bodyBuf.length < len) break;
        const bodyStr = bodyBuf.subarray(0, len).toString("utf8");
        buffer = bodyBuf.subarray(len).toString("utf8");
        processLine(bodyStr);
      } else {
        const nl = buffer.indexOf("\n");
        if (nl === -1) break;
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        processLine(line);
      }
    }
  });
}
