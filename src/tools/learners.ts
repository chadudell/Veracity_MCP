import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { Learner } from "../types.js";

const PATH = "/learners";

export function registerLearnerTools(
  server: McpServer,
  client: VeracityLRSClient,
  allowWrites: boolean
): void {
  server.tool(
    "list_learners",
    "Search and list learners in the Veracity LRS with optional pagination and filtering",
    {
      page: z.number().int().positive().optional().describe("Page number (starts at 1)"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page (max 100)"),
      email: z.string().optional().describe("Filter by exact email address"),
      name: z.string().optional().describe("Filter by name (case-insensitive, partial match)"),
    },
    async ({ page, limit, email, name }) => {
      const filter: Record<string, unknown> = {};
      if (email) filter.email = email;
      if (name) filter.firstName = { $regex: name, $options: "i" };
      const result = await client.list<Learner[]>(PATH, {
        page,
        limit,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, learners: items }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "get_learner",
    "Get a specific learner by their UUID",
    {
      id: z.string().describe("The learner's UUID"),
    },
    async ({ id }) => {
      const learner = await client.get<Learner>(PATH, id);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(learner, null, 2) }],
      };
    }
  );

  if (allowWrites) {
    server.tool(
      "create_learner",
      "Create a new learner in the Veracity LRS",
      {
        firstName: z.string().describe("Learner's first name"),
        lastName: z.string().describe("Learner's last name"),
        email: z.string().email().describe("Learner's email address"),
      },
      async ({ firstName, lastName, email }) => {
        const learner = await client.create<Learner>(PATH, { firstName, lastName, email });
        return {
          content: [{ type: "text" as const, text: JSON.stringify(learner, null, 2) }],
        };
      }
    );

    server.tool(
      "update_learner",
      "Update an existing learner's details",
      {
        id: z.string().describe("The learner's UUID"),
        firstName: z.string().optional().describe("Updated first name"),
        lastName: z.string().optional().describe("Updated last name"),
        email: z.string().email().optional().describe("Updated email address"),
      },
      async ({ id, ...fields }) => {
        const body = Object.fromEntries(
          Object.entries(fields).filter(([, v]) => v !== undefined)
        );
        const learner = await client.update<Learner>(PATH, id, body);
        return {
          content: [{ type: "text" as const, text: JSON.stringify(learner, null, 2) }],
        };
      }
    );
  }
}
