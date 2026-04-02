import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { XAPIAccessKey } from "../types.js";

const PATH = "/xapi-access-keys";

export function registerKeyTools(
  server: McpServer,
  client: VeracityLRSClient,
  allowWrites: boolean
): void {
  server.tool(
    "list_xapi_keys",
    "List xAPI access keys configured in the LRS (keys are used for xAPI statement read/write access)",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
    },
    async ({ page, limit }) => {
      const result = await client.list<XAPIAccessKey[]>(PATH, { page, limit });
      const items = Array.isArray(result) ? result : [];
      // Redact sensitive key values in output
      const redacted = items.map((k) => ({
        ...k,
        password: k.password ? "***REDACTED***" : undefined,
      }));
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: redacted.length, keys: redacted }, null, 2),
          },
        ],
      };
    }
  );

  if (allowWrites) {
    server.tool(
      "create_xapi_key",
      "Create a new xAPI access key for authenticating xAPI statement requests",
      {
        name: z
          .string()
          .min(2)
          .max(100)
          .describe("Name/label for the access key"),
        permission: z
          .enum(["", "lrs.api.*", "lrs.api.**.read", "lrs.api.**.write", "lrs.api.none"])
          .optional()
          .describe(
            "Permission level: '' (full), 'lrs.api.*' (all), 'lrs.api.**.read' (read-only), 'lrs.api.**.write' (write-only), 'lrs.api.none' (none)"
          ),
      },
      async ({ name, permission }) => {
        const body: Record<string, unknown> = { name };
        if (permission !== undefined) body.permission = permission;
        const key = await client.create<XAPIAccessKey>(PATH, body);
        return {
          content: [{ type: "text" as const, text: JSON.stringify(key, null, 2) }],
        };
      }
    );
  }
}
