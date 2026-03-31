import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { XAPIClient, XAPIStatement } from "../xapi-client.js";
import { XAPI_SHORTCUTS, SHORTCUT_KEYS, verbLabel, activityTypeLabel } from "../xapi-vocab.js";

// ── Schemas ──────────────────────────────────────────────────────────────────

const ResultFilter = z.enum(["all", "passed_only", "failed_only", "completed_only", "incomplete_only"]);
const SortBy = z.enum(["newest", "oldest", "highest_score", "lowest_score", "longest_time", "shortest_time"]);

const shortcutDescriptions = SHORTCUT_KEYS.map(
  (k) => `${k}: ${XAPI_SHORTCUTS[k].description}`
).join("; ");

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Parse ISO 8601 duration string to total seconds (best-effort) */
function durationToSeconds(iso: string): number {
  const m = iso.match(/^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/);
  if (!m) return 0;
  const [, , , d, h, min, s] = m;
  return (
    (parseInt(d ?? "0") * 86400) +
    (parseInt(h ?? "0") * 3600) +
    (parseInt(min ?? "0") * 60) +
    parseFloat(s ?? "0")
  );
}

/** Extract a display name + email from an xAPI actor */
function actorInfo(actor: XAPIStatement["actor"]): { name?: string; email?: string } {
  if (!actor) return {};
  const email = actor.mbox?.replace("mailto:", "");
  const name = actor.name;
  return { name, email };
}

/** Build a human-readable normalized statement record */
function normalizeStatement(stmt: XAPIStatement): Record<string, unknown> {
  const actor = actorInfo(stmt.actor);
  const verbIri = stmt.verb?.id ?? "";
  const verbDisplay =
    stmt.verb?.display?.["en-US"] ??
    stmt.verb?.display?.["en"] ??
    verbLabel(verbIri);
  const activityName =
    stmt.object?.definition?.name?.["en-US"] ??
    stmt.object?.definition?.name?.["en"] ??
    stmt.object?.id;
  const activityTypeIri = stmt.object?.definition?.type ?? "";

  const out: Record<string, unknown> = {
    when: stmt.timestamp ?? stmt.stored,
    who: Object.fromEntries(
      Object.entries(actor).filter(([, v]) => v !== undefined)
    ),
    what: verbDisplay,
    activity: activityName,
    activity_type: activityTypeLabel(activityTypeIri),
  };

  if (stmt.result) {
    const r = stmt.result;
    if (r.score && Object.values(r.score).some((v) => v !== undefined)) {
      out.score = Object.fromEntries(
        Object.entries(r.score).filter(([, v]) => v !== undefined)
      );
    }
    if (r.success !== undefined) out.success = r.success;
    if (r.completion !== undefined) out.completed = r.completion;
    if (r.duration) out.duration = r.duration;
    if (r.response) out.response = r.response;
  }

  return out;
}

/** Apply result filter post-fetch */
function applyResultFilter(
  stmts: XAPIStatement[],
  filter: z.infer<typeof ResultFilter>
): XAPIStatement[] {
  switch (filter) {
    case "passed_only":    return stmts.filter((s) => s.result?.success === true);
    case "failed_only":    return stmts.filter((s) => s.result?.success === false);
    case "completed_only": return stmts.filter((s) => s.result?.completion === true);
    case "incomplete_only":return stmts.filter((s) => s.result?.completion === false || s.result?.completion === undefined);
    default:               return stmts;
  }
}

/** Apply sort */
function applySort(
  stmts: XAPIStatement[],
  sortBy: z.infer<typeof SortBy>
): XAPIStatement[] {
  const copy = [...stmts];
  switch (sortBy) {
    case "oldest":
      return copy.sort((a, b) =>
        (a.timestamp ?? "").localeCompare(b.timestamp ?? "")
      );
    case "highest_score":
      return copy.sort(
        (a, b) => (b.result?.score?.raw ?? -Infinity) - (a.result?.score?.raw ?? -Infinity)
      );
    case "lowest_score":
      return copy.sort(
        (a, b) => (a.result?.score?.raw ?? Infinity) - (b.result?.score?.raw ?? Infinity)
      );
    case "longest_time":
      return copy.sort(
        (a, b) =>
          durationToSeconds(b.result?.duration ?? "") -
          durationToSeconds(a.result?.duration ?? "")
      );
    case "shortest_time":
      return copy.sort(
        (a, b) =>
          durationToSeconds(a.result?.duration ?? "") -
          durationToSeconds(b.result?.duration ?? "")
      );
    case "newest":
    default:
      return copy.sort((a, b) =>
        (b.timestamp ?? "").localeCompare(a.timestamp ?? "")
      );
  }
}

// ── Tool registration ─────────────────────────────────────────────────────────

export function registerStatementTools(server: McpServer, xapiClient: XAPIClient): void {
  server.tool(
    "get_learning_activity",
    "Query xAPI learning events. Use shortcuts like 'course_completed', 'assessment_passed', or 'event_attended' " +
      "to find what learners have done. Filter by person, date range, and outcome. " +
      `Available shortcuts — ${shortcutDescriptions}`,
    {
      shortcut: z
        .enum(SHORTCUT_KEYS as [string, ...string[]])
        .optional()
        .describe(
          "Activity shortcut — e.g. 'course_completed', 'assessment_passed', 'event_attended'. " +
            "Translates to the correct xAPI verb + activity type automatically."
        ),
      learner_email: z
        .string()
        .optional()
        .describe("Show activity for a specific person by email address"),
      since: z
        .string()
        .optional()
        .describe("Show activity on or after this date — ISO format, e.g. 2026-01-01"),
      until: z
        .string()
        .optional()
        .describe("Show activity on or before this date — ISO format, e.g. 2026-12-31"),
      result: ResultFilter.optional()
        .default("all")
        .describe(
          "Filter by outcome: all (default), passed_only, failed_only, completed_only, incomplete_only"
        ),
      sort_by: SortBy.optional()
        .default("newest")
        .describe(
          "Sort order: newest (default), oldest, highest_score, lowest_score, longest_time, shortest_time"
        ),
      exclude_emails: z
        .array(z.string())
        .optional()
        .describe("Exclude these email addresses — useful for filtering out test accounts or admins"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(25)
        .describe("Maximum number of results to return (1–100, default 25)"),
      verb: z
        .string()
        .optional()
        .describe("Advanced: raw xAPI verb IRI — overrides shortcut verb if provided"),
      activity_id: z
        .string()
        .optional()
        .describe("Advanced: filter to a specific activity by its xAPI activity URL"),
    },
    async ({ shortcut, learner_email, since, until, result, sort_by, exclude_emails, limit, verb, activity_id }) => {
      // Resolve verb + activityType from shortcut
      let resolvedVerb: string | undefined = verb;
      let resolvedActivityType: string | undefined;

      if (shortcut && !verb) {
        const entry = XAPI_SHORTCUTS[shortcut as keyof typeof XAPI_SHORTCUTS];
        resolvedVerb = entry.verb;
        resolvedActivityType = entry.activityType;
      }

      // Build agent filter
      let agent: object | undefined;
      if (learner_email) {
        agent = { objectType: "Agent", mbox: `mailto:${learner_email}` };
      }

      try {
        // Fetch enough statements to accommodate post-fetch filtering
        const fetchLimit = Math.min((limit ?? 25) * 4, 100);

        const page = await xapiClient.getStatements({
          verb: resolvedVerb,
          agent,
          activity: activity_id ?? resolvedActivityType,
          since: since ? new Date(since).toISOString() : undefined,
          until: until ? new Date(until).toISOString() : undefined,
          limit: fetchLimit,
          format: "exact",
        });

        let stmts = page.statements;

        // Apply exclude_emails filter
        if (exclude_emails && exclude_emails.length > 0) {
          const excluded = new Set(exclude_emails.map((e) => e.toLowerCase()));
          stmts = stmts.filter((s) => {
            const email = s.actor?.mbox?.replace("mailto:", "").toLowerCase() ?? "";
            return !excluded.has(email);
          });
        }

        // Apply result filter
        stmts = applyResultFilter(stmts, result ?? "all");

        // Sort
        stmts = applySort(stmts, sort_by ?? "newest");

        // Trim to requested limit
        stmts = stmts.slice(0, limit ?? 25);

        const normalized = stmts.map(normalizeStatement);

        const output = {
          count: normalized.length,
          filters_applied: {
            shortcut: shortcut ?? null,
            learner_email: learner_email ?? null,
            since: since ?? null,
            until: until ?? null,
            result: result ?? "all",
            sort_by: sort_by ?? "newest",
            excluded_emails: exclude_emails ?? [],
          },
          results: normalized,
          ...(page.more ? { more_available: true } : {}),
        };

        return {
          content: [{ type: "text" as const, text: JSON.stringify(output, null, 2) }],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                { error: (err as Error).message.replace(/key=[^\s,]+/gi, "key=***") },
                null,
                2
              ),
            },
          ],
        };
      }
    }
  );
}
