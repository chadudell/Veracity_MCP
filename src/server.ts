import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "./client.js";
import { registerLearnerTools } from "./tools/learners.js";
import { registerCourseTools } from "./tools/courses.js";
import { registerClassTools } from "./tools/classes.js";
import { registerLaunchTools } from "./tools/launches.js";
import { registerKeyTools } from "./tools/keys.js";
import { registerAnalyticsTools } from "./tools/analytics.js";

export function createServer(client: VeracityLRSClient): McpServer {
  const server = new McpServer({
    name: "veracity-lrs",
    version: "1.0.0",
  });

  // Connection info tool — registered directly since it's simple
  server.tool(
    "get_connection_info",
    "Show the current Veracity LRS connection details (URL and profile name, never the API key)",
    {},
    async () => {
      const info: Record<string, string> = {
        url: client.url,
      };
      if (client.profileName) {
        info.profile = client.profileName;
      }
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(info, null, 2) },
        ],
      };
    }
  );

  // Register all tool groups
  registerLearnerTools(server, client);
  registerCourseTools(server, client);
  registerClassTools(server, client);
  registerLaunchTools(server, client);
  registerKeyTools(server, client);
  registerAnalyticsTools(server, client);

  return server;
}
