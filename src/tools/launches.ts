import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { Launch } from "../types.js";

const PATH = "/launches";

export function registerLaunchTools(
  server: McpServer,
  client: VeracityLRSClient,
  allowWrites: boolean
): void {
  server.tool(
    "list_launches",
    "List content launches in the Veracity LRS with optional filtering",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
      learner_id: z.string().optional().describe("Filter launches by learner UUID"),
      content_id: z.string().optional().describe("Filter launches by content/lesson UUID"),
    },
    async ({ page, limit, learner_id, content_id }) => {
      const filter: Record<string, unknown> = {};
      if (learner_id) filter.learnerId = learner_id;
      if (content_id) filter.contentId = content_id;
      const result = await client.list<Launch[]>(PATH, {
        page,
        limit,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, launches: items }, null, 2),
          },
        ],
      };
    }
  );

  if (allowWrites) {
    server.tool(
      "create_launch",
      "Launch content for a learner — creates a new launch session in the LRS",
      {
        learnerId: z.string().describe("UUID of the learner"),
        contentId: z.string().describe("UUID of the content/lesson to launch"),
        courseContext: z.string().optional().describe("Optional course UUID for context"),
      },
      async ({ learnerId, contentId, courseContext }) => {
        const body: Record<string, unknown> = { learnerId, contentId };
        if (courseContext) body.courseContext = courseContext;
        const launch = await client.create<Launch>(PATH, body);
        return {
          content: [{ type: "text" as const, text: JSON.stringify(launch, null, 2) }],
        };
      }
    );
  }
}
