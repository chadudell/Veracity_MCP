import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "./client.js";
import type { XAPIClient } from "./xapi-client.js";
import type { Logger } from "./logger.js";
import type { ResolvedConfig } from "./types.js";
import { registerLearnerTools } from "./tools/learners.js";
import { registerCourseTools } from "./tools/courses.js";
import { registerClassTools } from "./tools/classes.js";
import { registerLaunchTools } from "./tools/launches.js";
import { registerKeyTools } from "./tools/keys.js";
import { registerAnalyticsTools } from "./tools/analytics.js";
import { registerStatementTools } from "./tools/statements.js";
import { registerMeasureTools } from "./tools/measures.js";

export function createServer(
  client: VeracityLRSClient,
  config: ResolvedConfig,
  logger: Logger,
  xapiClient?: XAPIClient
): McpServer {
  const server = new McpServer({
    name: "veracity-lrs",
    version: "1.1.0",
  });

  // Connection info tool — registered directly since it's simple
  server.tool(
    "get_connection_info",
    "Show the current Veracity LRS connection details (URL, profile name, and write mode). Never reveals API keys.",
    {},
    async () => {
      const info: Record<string, string> = {
        url: client.url,
        mode: config.allowWrites ? "read-write" : "read-only",
      };
      if (client.profileName) {
        info.profile = client.profileName;
      }
      if (xapiClient) {
        info.xapi_url = xapiClient.xapiUrl;
      }
      if (!config.allowWrites) {
        info.note =
          "Write tools are disabled. Set VERACITY_ENABLE_WRITE_TOOLS=true to enable create/update operations.";
      }
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(info, null, 2) },
        ],
      };
    }
  );

  // Register all read tool groups
  registerLearnerTools(server, client, config.allowWrites);
  registerCourseTools(server, client, config.allowWrites);
  registerClassTools(server, client, config.allowWrites);
  registerLaunchTools(server, client, config.allowWrites);
  registerKeyTools(server, client, config.allowWrites);
  registerAnalyticsTools(server, client);

  // xAPI tools — only registered when credentials are present
  if (xapiClient) {
    registerStatementTools(server, xapiClient);
    registerMeasureTools(server, xapiClient, client);
  }

  logger.info("server.start", {
    url: client.url,
    profile: client.profileName ?? null,
    xapi_enabled: !!xapiClient,
    write_mode: config.allowWrites,
    log_level: config.logLevel,
  });

  return server;
}
