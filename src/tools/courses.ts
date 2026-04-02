import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { VeracityLRSClient } from "../client.js";
import type { Course, Content } from "../types.js";

const COURSES_PATH = "/courses";
const CONTENT_PATH = "/lessons";

export function registerCourseTools(
  server: McpServer,
  client: VeracityLRSClient,
  allowWrites: boolean
): void {
  server.tool(
    "list_courses",
    "Search and list courses in the Veracity LRS",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
      title: z.string().optional().describe("Filter by title (case-insensitive, partial match)"),
    },
    async ({ page, limit, title }) => {
      const filter: Record<string, unknown> = {};
      if (title) filter.title = { $regex: title, $options: "i" };
      const result = await client.list<Course[]>(COURSES_PATH, {
        page,
        limit,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, courses: items }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "get_course",
    "Get a specific course by UUID, including its associated lessons",
    {
      id: z.string().describe("The course UUID"),
    },
    async ({ id }) => {
      const course = await client.get<Course>(COURSES_PATH, id);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(course, null, 2) }],
      };
    }
  );

  server.tool(
    "list_content",
    "List content items (lessons) in the Veracity LRS",
    {
      page: z.number().int().positive().optional().describe("Page number"),
      limit: z.number().int().positive().max(100).optional().describe("Results per page"),
      title: z.string().optional().describe("Filter by title (case-insensitive, partial match)"),
    },
    async ({ page, limit, title }) => {
      const filter: Record<string, unknown> = {};
      if (title) filter.title = { $regex: title, $options: "i" };
      const result = await client.list<Content[]>(CONTENT_PATH, {
        page,
        limit,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      });
      const items = Array.isArray(result) ? result : [];
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ count: items.length, content: items }, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "get_content",
    "Get a specific content item (lesson) by UUID",
    {
      id: z.string().describe("The content/lesson UUID"),
    },
    async ({ id }) => {
      const item = await client.get<Content>(CONTENT_PATH, id);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(item, null, 2) }],
      };
    }
  );

  if (allowWrites) {
    server.tool(
      "create_course",
      "Create a new course in the Veracity LRS",
      {
        title: z.string().describe("Course title"),
        description: z.string().optional().describe("Course description"),
        activityID: z.string().optional().describe("xAPI activity ID URI"),
        activityType: z.string().optional().describe("xAPI activity type URI"),
        lessons: z
          .array(z.string())
          .optional()
          .describe("Array of lesson/content UUIDs to include"),
      },
      async ({ title, description, activityID, activityType, lessons }) => {
        const body: Record<string, unknown> = { title };
        if (description) body.description = description;
        if (activityID) body.activityID = activityID;
        if (activityType) body.activityType = activityType;
        if (lessons) body.lessons = lessons;
        const course = await client.create<Course>(COURSES_PATH, body);
        return {
          content: [{ type: "text" as const, text: JSON.stringify(course, null, 2) }],
        };
      }
    );
  }
}
