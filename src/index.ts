#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveConfig } from "./config.js";
import { VeracityLRSClient } from "./client.js";
import { createServer } from "./server.js";

// Auto-load .env file from the project root (if present) — never overwrites
// env vars already set by the shell or Claude Desktop config
function loadDotEnv(): void {
  const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
  const envPath = resolve(projectRoot, ".env");
  if (!existsSync(envPath)) return;
  try {
    const lines = readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // .env unreadable — silently ignore, config.ts will surface missing vars
  }
}

async function main(): Promise<void> {
  loadDotEnv();

  // Resolve configuration from CLI args, env vars, or profiles
  const config = resolveConfig(process.argv.slice(2));

  // Create the API client
  const client = new VeracityLRSClient(config);

  // Create and configure the MCP server
  const server = createServer(client);

  // Connect via stdio transport (for Claude Code / Claude Desktop)
  const transport = new StdioServerTransport();
  await server.connect(transport);

  const profileInfo = config.profileName
    ? ` (profile: ${config.profileName})`
    : "";
  console.error(
    `[veracity-lrs] MCP server running — connected to ${config.url}${profileInfo}`
  );
}

main().catch((err) => {
  console.error("[veracity-lrs] Fatal error:", err.message || err);
  process.exit(1);
});
