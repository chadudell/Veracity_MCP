import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { EmbeddableDashboard, EmbeddableChart, ClientLog } from "../types.js";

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
      const result = await client.list<EmbeddableDashboard[]>("/embeddableDashboards", {
        page,
        limit,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, dashboards: items }, null, 2),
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
      const result = await client.list<EmbeddableChart[]>("/embeddableCharts", {
        page,
        limit,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, charts: items }, null, 2),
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
      since: z.string().optional().describe("Show logs on or after this date — ISO format, e.g. 2026-01-01"),
      until: z.string().optional().describe("Show logs on or before this date — ISO format"),
    },
    async ({ page, limit, since, until }) => {
      const filter: Record<string, unknown> = {};
      if (since || until) {
        const dateFilter: Record<string, string> = {};
        if (since) dateFilter.$gte = new Date(since).toISOString();
        if (until) dateFilter.$lte = new Date(until).toISOString();
        filter.timestamp = dateFilter;
      }
      const result = await client.list<ClientLog[]>("/logs", {
        page,
        limit,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, logs: items }, null, 2),
          },
        ],
      };
    }
  );
}
