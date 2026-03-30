import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { Launch } from "../types.js";

const PATH = "/launches";

export function registerLaunchTools(
  server: McpServer,
  client: VeracityLRSClient
): void {
  server.tool(
    "list_launches",
    "List content launches in the Veracity LRS with optional filtering",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
      search: z.string().optional().describe(
        "Search filter as MongoDB query JSON string, e.g. {\"learnerId\": \"<uuid>\"}"
      ),
    },
    async ({ page, limit, search }) => {
      const searchObj = search ? JSON.parse(search) : undefined;
      const result = await client.list<Launch[]>(PATH, {
        page,
        limit,
        search: searchObj,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              { count: items.length, launches: items },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "create_launch",
    "Launch content for a learner — creates a new launch session in the LRS",
    {
      learnerId: z.string().describe("UUID of the learner"),
      contentId: z.string().describe("UUID of the content/lesson to launch"),
      courseContext: z.string().optional().describe(
        "Optional course UUID for context"
      ),
      customData: z.string().optional().describe(
        "Optional custom data as a JSON string"
      ),
    },
    async ({ learnerId, contentId, courseContext, customData }) => {
      const body: Record<string, unknown> = { learnerId, contentId };
      if (courseContext) body.courseContext = courseContext;
      if (customData) body.customData = JSON.parse(customData);
      const launch = await client.create<Launch>(PATH, body);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(launch, null, 2) },
        ],
      };
    }
  );
}
