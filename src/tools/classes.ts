import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { LRSClass } from "../types.js";

const PATH = "/classes";

export function registerClassTools(
  server: McpServer,
  client: VeracityLRSClient
): void {
  server.tool(
    "list_classes",
    "List classes in the Veracity LRS with optional pagination and search",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
      search: z.string().optional().describe(
        "Search filter as MongoDB query JSON string"
      ),
    },
    async ({ page, limit, search }) => {
      const searchObj = search ? JSON.parse(search) : undefined;
      const result = await client.list<LRSClass[]>(PATH, {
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
              { count: items.length, classes: items },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "get_class",
    "Get a specific class by UUID, including its members and course assignments",
    {
      id: z.string().describe("The class UUID"),
    },
    async ({ id }) => {
      const cls = await client.get<LRSClass>(PATH, id);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(cls, null, 2) },
        ],
      };
    }
  );

  server.tool(
    "create_class",
    "Create a new class with optional members and course assignments",
    {
      title: z.string().describe("Class title"),
      members: z
        .array(z.string())
        .optional()
        .describe("Array of learner UUIDs to add as members"),
      assignments: z
        .array(z.string())
        .optional()
        .describe("Array of course UUIDs to assign to the class"),
    },
    async ({ title, members, assignments }) => {
      const body: Record<string, unknown> = { title };
      if (members) body.members = members;
      if (assignments) body.assignments = assignments;
      const cls = await client.create<LRSClass>(PATH, body);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(cls, null, 2) },
        ],
      };
    }
  );
}
