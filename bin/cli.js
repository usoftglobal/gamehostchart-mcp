#!/usr/bin/env node
import { runCli } from "../src/cli.js";

try {
  const code = runCli(process.argv.slice(2));
  if (typeof code === "number" && code !== 0) {
    process.exit(code);
  }
} catch (err) {
  process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
}
