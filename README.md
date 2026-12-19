# `gamehostchart-mcp`
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-usoftglobal-gamehostchart-mcp-79aae366/badge.svg)](https://www.tensorblock.co/mcp/servers/github-usoftglobal-gamehostchart-mcp-79aae366)


[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-success.svg)](./package.json)

Open-source CLI and Model Context Protocol (MCP) server for **[GameHostChart](https://gamehostchart.com/)** — deterministic multiplayer game server RAM sizing, bandwidth estimation, and monthly/annual host pricing comparison across **40 multiplayer games** (Minecraft, Palworld, Valheim, Rust, ARK, Terraria, Satisfactory, FiveM, Enshrouded, CS2, and more) and **12 managed game hosts**.

> Built directly on the verified RAM sizing and renewal-pricing models behind [GameHostChart.com](https://gamehostchart.com/). Zero external runtime dependencies, offline-capable, and links directly to live interactive host matrices.

## Features

- **40-Game RAM & Bandwidth Sizing Engine** — Calculates base RAM + per-player memory footprint, vanilla/light/heavy modpack multipliers, 15% OS/JVM/GC headroom, standard tier snapping, peak upload Mbps, and single-thread CPU guidance ([RAM Calculator](https://gamehostchart.com/ram-calculator)).
- **12-Host Renewal & Promo-Cliff Comparison** — Compares RAM-tier, slot-billed, and hybrid hosts (Apex Hosting, BisectHosting, Hostinger Game Panel, Shockbyte, SparkedHost, GravelHost, Nitrado, GPORTAL, ZAP-Hosting, Nodecraft, PingPerfect, DatHost) with Month-1 promo cliff flags and billing-cycle discounts ([Host Comparison](https://gamehostchart.com/compare)).
- **Dual Mode (CLI + MCP Server)** — Run quick sizing checks from the shell (with `--json` support) or connect via stdio JSON-RPC to Claude Desktop, Cursor, VS Code, or Windsurf.

## Installation & Quickstart

```bash
# Run without installing globally
npx -y gamehostchart-mcp ram palworld --players 16 --mods light

# Or install globally
npm install -g gamehostchart-mcp
gamehostchart compare minecraft --players 20 --mods heavy --cycle annual
```

## CLI Usage & Real Output

### 1. Estimate Game Server RAM, Bandwidth & CPU

```bash
gamehostchart-mcp ram palworld --players 16 --mods light
```

```text
Palworld — Server Workload Sizing (16 players, light)
Raw RAM Estimate:        23.24 GB (mod multiplier 1.25x)
Recommended RAM Tier:    32 GB (+8.76 GB OS/GC headroom)
Peak Upload Bandwidth:   6.4 Mbps
Est. Monthly Transfer:   ~243 GB
CPU Advisory:            Multi-core & clock sensitive (4.4+ GHz multi-core (4+ threads)) — avoid heavily oversubscribed budget cores.

RAM calculator:          https://gamehostchart.com/ram-calculator
Host comparison:         https://gamehostchart.com/games/palworld-server-hosting
```

### 2. Compare Managed Hosts by Monthly & Annual TCO

```bash
gamehostchart-mcp compare minecraft --players 20 --mods heavy --cycle annual
```

```text
Minecraft — Host Comparison (20 players, heavy, 16 GB RAM, annual)
CPU Guidance: Single-thread bound (4.5+ GHz single-thread) — prioritize Ryzen 7000/5000 over older Xeon cores.

Host                 | Monthly   | Annual    | $/GB   | Pricing Basis
---------------------|-----------|-----------|--------|------------------------------
GravelHost           |    $17.71 |   $212.52 |  $1.11 | 16 GB RAM tier (unlimited slots)
Hostinger Game Panel |    $19.49 |   $233.88 |  $1.22 | 16 GB RAM tier (unlimited slots) (M1: $9.74)
SparkedHost          |    $22.44 |   $269.28 |  $1.40 | 16 GB RAM tier (unlimited slots)
GPORTAL              |    $29.23 |   $350.76 |  $1.83 | 20-slot bundle (~16 GB equivalent)
Nitrado              |    $31.27 |   $375.24 |  $1.95 | 20-slot bundle (~16 GB equivalent)
Shockbyte            |    $33.20 |   $398.40 |  $2.08 | 16 GB RAM tier (unlimited slots)
PingPerfect          |    $33.32 |   $399.84 |  $2.08 | 20 slots + 16 GB RAM config
Zap-Hosting          |    $33.92 |   $407.04 |  $2.12 | 20 slots + 16 GB RAM config
BisectHosting        |    $38.27 |   $459.24 |  $2.39 | 16 GB RAM tier (unlimited slots) (M1: $28.70)
Apex Hosting         |    $50.99 |   $611.88 |  $3.19 | 16 GB RAM tier (unlimited slots) (M1: $38.24)
Nodecraft            |    $54.38 |   $652.56 |  $3.40 | 16 GB RAM tier (unlimited slots)

Live matrix: https://gamehostchart.com/games/minecraft-server-hosting
```

### 3. Machine-Readable JSON Output

```bash
gamehostchart-mcp compare valheim --players 10 --region eu --json
gamehostchart-mcp list --type games --genre survival --json
```

## MCP Server Configuration

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "gamehostchart": {
      "command": "npx",
      "args": ["-y", "gamehostchart-mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "gamehostchart": {
      "command": "npx",
      "args": ["-y", "gamehostchart-mcp"]
    }
  }
}
```

### VS Code (`.vscode/mcp.json`)

```json
{
  "servers": {
    "gamehostchart": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "gamehostchart-mcp"]
    }
  }
}
```

## MCP Tools

| Tool | Description | Reference Calculator |
| :--- | :--- | :--- |
| `estimate_game_server_ram` | RAM tier sizing (+15% headroom), upload Mbps, monthly transfer GB, and CPU clock guidance for 40 games | [gamehostchart.com/ram-calculator](https://gamehostchart.com/ram-calculator) |
| `compare_game_server_hosts` | Rank 12 managed game hosts by monthly/annual TCO, $/GB, or CPU clock score with promo-cliff warnings | [gamehostchart.com/compare](https://gamehostchart.com/compare) |
| `list_games_and_hosts` | Browse all 40 indexed games and 12 managed hosts filtered by genre or region | [gamehostchart.com/games](https://gamehostchart.com/games) |

## Development & Testing

```bash
git clone https://github.com/usoftglobal/gamehostchart-mcp.git
cd gamehostchart-mcp
npm test
```

## License

MIT — see [LICENSE](./LICENSE). Interactive host comparison matrices, slot-vs-RAM guides, and self-hosting breakeven models are maintained at **[gamehostchart.com](https://gamehostchart.com/)**.
