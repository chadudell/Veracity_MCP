#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { resolveConfig } from "./config.js";
import { VeracityLRSClient } from "./client.js";
import { createServer } from "./server.js";

async function main(): Promise<void> {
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
