import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { Learner } from "../types.js";

const PATH = "/learners";

export function registerLearnerTools(
  server: McpServer,
  client: VeracityLRSClient
): void {
  server.tool(
    "list_learners",
    "Search and list learners in the Veracity LRS with optional pagination and filtering",
    {
      page: z.number().int().positive().optional().describe("Page number (starts at 1)"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page (max 100)"),
      search: z.string().optional().describe(
        "Search filter as a MongoDB query JSON string, e.g. {\"email\": \"user@example.com\"} or {\"firstName\": \"Jane\"}"
      ),
    },
    async ({ page, limit, search }) => {
      const searchObj = search ? JSON.parse(search) : undefined;
      const result = await client.list<Learner[]>(PATH, {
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
              { count: items.length, learners: items },
              null,
              2
            ),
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
        content: [
          { type: "text" as const, text: JSON.stringify(learner, null, 2) },
        ],
      };
    }
  );

  server.tool(
    "create_learner",
    "Create a new learner in the Veracity LRS",
    {
      firstName: z.string().describe("Learner's first name"),
      lastName: z.string().describe("Learner's last name"),
      email: z.string().email().describe("Learner's email address"),
      actor: z.string().optional().describe(
        "Optional xAPI actor JSON object as a string"
      ),
    },
    async ({ firstName, lastName, email, actor }) => {
      const body: Record<string, unknown> = { firstName, lastName, email };
      if (actor) {
        body.actor = JSON.parse(actor);
      }
      const learner = await client.create<Learner>(PATH, body);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(learner, null, 2) },
        ],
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
        content: [
          { type: "text" as const, text: JSON.stringify(learner, null, 2) },
        ],
      };
    }
  );
}
