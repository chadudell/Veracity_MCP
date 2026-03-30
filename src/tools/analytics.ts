import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type {
  EmbeddableDashboard,
  EmbeddableChart,
  ClientLog,
} from "../types.js";

export function registerAnalyticsTools(
  server: McpServer,
  client: VeracityLRSClient
): void {
  server.tool(
    "list_dashboards",
    "List embeddable dashboards configured in the Veracity LRS",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
    },
    async ({ page, limit }) => {
      const result = await client.list<EmbeddableDashboard[]>(
        "/embeddableDashboards",
        { page, limit }
      );
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              { count: items.length, dashboards: items },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "list_charts",
    "List embeddable charts configured in the Veracity LRS",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
    },
    async ({ page, limit }) => {
      const result = await client.list<EmbeddableChart[]>(
        "/embeddableCharts",
        { page, limit }
      );
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              { count: items.length, charts: items },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "get_logs",
    "View client logs from the Veracity LRS for debugging and auditing",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
      search: z.string().optional().describe(
        "Search filter as MongoDB query JSON string"
      ),
    },
    async ({ page, limit, search }) => {
      const searchObj = search ? JSON.parse(search) : undefined;
      const result = await client.list<ClientLog[]>("/logs", {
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
              { count: items.length, logs: items },
              null,
              2
            ),
          },
        ],
      };
    }
  );
}
