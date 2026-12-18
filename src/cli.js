import {
  estimateGameRequirements,
  compareHostsForGame,
  listCatalog,
  formatUsd,
  SITE_BASE_URL,
} from "./engine.js";
import { SERVER_NAME, SERVER_VERSION, startStdioMcpServer } from "./mcp.js";

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v") {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function numFlag(flags, key, fallback = undefined) {
  if (flags[key] === undefined) return fallback;
  const n = Number(flags[key]);
  if (!Number.isFinite(n)) throw new Error(`Flag --${key} must be a valid number.`);
  return n;
}

export function getHelpText() {
  return `${SERVER_NAME} v${SERVER_VERSION} — Game Server RAM Sizing & Host Cost CLI + MCP Server
Interactive calculators & live benchmarks: ${SITE_BASE_URL}

USAGE:
  gamehostchart-mcp mcp                              Start stdio MCP server (default when piped)
  gamehostchart-mcp ram <game> [options]             Calculate RAM tier, bandwidth, and CPU guidance
  gamehostchart-mcp compare <game> [options]         Rank managed game hosts by monthly/annual TCO
  gamehostchart-mcp list [--type games|hosts] [--genre <str>] [--region na|eu|apac]

OPTIONS (all commands support --json):
  --players <n>                  Concurrent player count (1–64)
  --mods <vanilla|light|heavy>   Mod/plugin workload (default: vanilla)
  --hours <n>                    Daily active server hours (default: 6)
  --world-age <num>              World size multiplier (default: 1.0)
  --cycle <monthly|quarterly|annual> Billing cycle (default: monthly)
  --region <all|na|eu|apac>      Datacenter region filter (default: all)
  --dedicated-ip                 Include dedicated IP monthly add-on
  --sort <monthly|perGb|cpu>     Sort order for host comparison (default: monthly)
  --json                         Output structured JSON
  -h, --help                     Show help
  -v, --version                  Show version

EXAMPLES:
  gamehostchart-mcp ram palworld --players 16 --mods light
  gamehostchart-mcp compare minecraft --players 20 --mods heavy --cycle annual
  gamehostchart-mcp compare valheim --players 10 --region eu --json
`;
}

export function runCli(argv = process.argv.slice(2), { isTTY = process.stdin.isTTY } = {}) {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];

  if (flags.version) {
    console.log(`${SERVER_NAME} ${SERVER_VERSION}`);
    return 0;
  }
  if (cmd === "mcp" || flags.mcp || flags.stdio || (!cmd && !flags.help && !isTTY)) {
    startStdioMcpServer();
    return null;
  }
  if (!cmd || flags.help) {
    console.log(getHelpText());
    return 0;
  }

  const asJson = Boolean(flags.json);

  if (cmd === "ram") {
    const game = positionals[1] || flags.game;
    if (!game) throw new Error("Missing game argument. Example: gamehostchart-mcp ram palworld --players 16");
    const res = estimateGameRequirements({
      game,
      players: numFlag(flags, "players"),
      modLoad: typeof flags.mods === "string" ? flags.mods : "vanilla",
      dailyActiveHours: numFlag(flags, "hours", 6),
      worldAgeFactor: numFlag(flags, "world-age", 1.0),
    });
    if (asJson) { console.log(JSON.stringify(res, null, 2)); return 0; }
    console.log(`${res.game.name} — Server Workload Sizing (${res.inputs.players} players, ${res.inputs.modLoad})`);
    console.log(`Raw RAM Estimate:        ${res.rawRamGb} GB (mod multiplier ${res.modMultiplier}x)`);
    console.log(`Recommended RAM Tier:    ${res.recommendedRamGb} GB (+${res.safeHeadroomGb} GB OS/GC headroom)`);
    console.log(`Peak Upload Bandwidth:   ${res.peakUploadMbps} Mbps`);
    console.log(`Est. Monthly Transfer:   ~${res.estimatedMonthlyTransferGb} GB`);
    console.log(`CPU Advisory:            ${res.cpuAdvisory}`);
    if (res.highRamAdvisory) console.log(`High-RAM Advisory:       ${res.highRamAdvisory}`);
    console.log(`\nRAM calculator:          ${res.ramCalculatorUrl}`);
    console.log(`Host comparison:         ${res.citationUrl}`);
    return 0;
  }

  if (cmd === "compare") {
    const game = positionals[1] || flags.game;
    if (!game) throw new Error("Missing game argument. Example: gamehostchart-mcp compare minecraft --players 20 --mods heavy");
    const res = compareHostsForGame({
      game,
      players: numFlag(flags, "players"),
      modLoad: typeof flags.mods === "string" ? flags.mods : "vanilla",
      dailyActiveHours: numFlag(flags, "hours", 6),
      worldAgeFactor: numFlag(flags, "world-age", 1.0),
      billingCycle: typeof flags.cycle === "string" ? flags.cycle : "monthly",
      region: typeof flags.region === "string" ? flags.region : "all",
      includeDedicatedIp: Boolean(flags["dedicated-ip"]),
      sortBy: typeof flags.sort === "string" ? flags.sort : "monthly",
    });
    if (asJson) { console.log(JSON.stringify(res, null, 2)); return 0; }
    console.log(`${res.estimate.game.name} — Host Comparison (${res.estimate.inputs.players} players, ${res.estimate.inputs.modLoad}, ${res.estimate.recommendedRamGb} GB RAM, ${res.billingCycle})`);
    console.log(`CPU Guidance: ${res.estimate.cpuAdvisory}\n`);
    console.log("Host                 | Monthly   | Annual    | $/GB   | Pricing Basis");
    console.log("---------------------|-----------|-----------|--------|------------------------------");
    for (const q of res.quotes) {
      const promo = q.hasPromoCliff ? ` (M1: ${formatUsd(q.firstMonthPromoUsd)})` : "";
      console.log(
        `${q.hostName.padEnd(20)} | ${formatUsd(q.totalMonthlyUsd).padStart(9)} | ${formatUsd(q.annualTotalUsd).padStart(9)} | ${formatUsd(q.effectivePerGbUsd).padStart(6)} | ${q.pricingBasisNote}${promo}`
      );
    }
    console.log(`\nLive matrix: ${res.citationUrl}`);
    return 0;
  }

  if (cmd === "list") {
    const res = listCatalog({
      type: typeof flags.type === "string" ? flags.type : "all",
      genre: typeof flags.genre === "string" ? flags.genre : null,
      region: typeof flags.region === "string" ? flags.region : "all",
    });
    if (asJson) { console.log(JSON.stringify(res, null, 2)); return 0; }
    if (res.games.length > 0) {
      console.log(`Games (${res.games.length}):`);
      for (const g of res.games) {
        console.log(`  - ${g.shortSlug.padEnd(20)} ${g.name} (${g.genre}, base ${g.baseRamGb}GB, +${g.ramPerPlayerMb}MB/player, CPU: ${g.cpuSensitivity})`);
      }
    }
    if (res.hosts.length > 0) {
      console.log(`\nManaged Hosts (${res.hosts.length}):`);
      for (const h of res.hosts) {
        console.log(`  - ${h.slug.padEnd(22)} ${h.name} (${h.billingModel}, ref $${h.referencePricePerGbUsd}/GB, CPU score ${h.cpuClockScore})`);
      }
    }
    console.log(`\nBrowse all games: ${res.citationUrl}`);
    return 0;
  }

  throw new Error(`Unknown command "${cmd}". Run "gamehostchart-mcp --help" for usage.`);
}
