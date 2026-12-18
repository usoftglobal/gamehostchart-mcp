import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GAMES,
  HOSTS,
  estimateGameRequirements,
  compareHostsForGame,
} from "../src/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../bin/cli.js");

test("catalog indexes 40 games and 12 managed game hosts", () => {
  assert.equal(GAMES.length, 40);
  assert.equal(HOSTS.length, 12);
});

test("Palworld RAM scales up steeply with players and heavy mods", () => {
  const vanilla = estimateGameRequirements({ game: "palworld", players: 8, modLoad: "vanilla" });
  const heavy = estimateGameRequirements({ game: "palworld", players: 24, modLoad: "heavy" });
  assert.ok(vanilla.recommendedRamGb >= 12);
  assert.ok(heavy.recommendedRamGb > vanilla.recommendedRamGb);
  assert.equal(vanilla.citationUrl, "https://gamehostchart.com/games/palworld-server-hosting");
});

test("Minecraft heavy modded comparison sorts quotes ascending by monthly cost", () => {
  const cmp = compareHostsForGame({ game: "minecraft", players: 20, modLoad: "heavy", billingCycle: "monthly" });
  assert.ok(cmp.quotes.length >= 5);
  for (let i = 1; i < cmp.quotes.length; i++) {
    assert.ok(cmp.quotes[i].totalMonthlyUsd >= cmp.quotes[i - 1].totalMonthlyUsd);
  }
});

test("Annual billing reduces monthly equivalent vs monthly billing", () => {
  const monthly = compareHostsForGame({ game: "valheim", players: 10, billingCycle: "monthly" });
  const annual = compareHostsForGame({ game: "valheim", players: 10, billingCycle: "annual" });
  const mHost = monthly.quotes.find((q) => q.hostSlug === "bisecthosting") || monthly.quotes[0];
  const aHost = annual.quotes.find((q) => q.hostSlug === mHost.hostSlug);
  assert.ok(aHost.totalMonthlyUsd <= mHost.totalMonthlyUsd);
});

test("CLI --json and MCP stdio server work end to end", async () => {
  const out = execFileSync(process.execPath, [CLI_PATH, "compare", "rust", "--players", "25", "--json"], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.estimate.game.shortSlug, "rust");
  assert.ok(parsed.quotes.length > 0);

  const child = spawn(process.execPath, [CLI_PATH, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  const responses = [];
  let buf = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line) responses.push(JSON.parse(line));
    }
  });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {} } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "compare_game_server_hosts", arguments: { game: "satisfactory", players: 8, mod_load: "light" } } });
  child.stdin.end();
  await new Promise((resolve) => child.on("close", resolve));

  assert.equal(responses.length, 3);
  assert.equal(responses[1].result.tools.length, 3);
  assert.equal(responses[2].result.structuredContent.estimate.game.shortSlug, "satisfactory");
  assert.match(responses[2].result.content[0].text, /https:\/\/gamehostchart\.com\/games\/satisfactory-server-hosting/);
});
