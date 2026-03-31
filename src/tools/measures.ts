import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { XAPIClient } from "../xapi-client.js";
import type { VeracityLRSClient } from "../client.js";
import { XAPI_SHORTCUTS, SHORTCUT_KEYS } from "../xapi-vocab.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function isoDate(date: string): string {
  return new Date(date).toISOString();
}

/** Build a $match stage for verb + activityType, date range, and excluded emails */
function buildMatchStage(opts: {
  verbIri?: string;
  activityTypeIri?: string;
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];  // for class_id scoping
}): object {
  const match: Record<string, unknown> = {};

  if (opts.verbIri) {
    match["statement.verb.id"] = opts.verbIri;
  }
  if (opts.activityTypeIri) {
    match["statement.object.definition.type"] = opts.activityTypeIri;
  }

  const dateFilter: Record<string, string> = {};
  if (opts.since) dateFilter["$gte"] = isoDate(opts.since);
  if (opts.until) dateFilter["$lte"] = isoDate(opts.until);
  if (Object.keys(dateFilter).length > 0) {
    match["statement.timestamp"] = dateFilter;
  }

  if (opts.excludeEmails && opts.excludeEmails.length > 0) {
    match["statement.actor.mbox"] = {
      $nin: opts.excludeEmails.map((e) => `mailto:${e}`),
    };
  }

  if (opts.actorMboxes && opts.actorMboxes.length > 0) {
    match["statement.actor.mbox"] = {
      ...(match["statement.actor.mbox"] as object ?? {}),
      $in: opts.actorMboxes,
    };
  }

  return { $match: match };
}

// ── Pipeline builders ─────────────────────────────────────────────────────────

function buildTrainingCompletionPipeline(opts: {
  verbIri?: string;
  activityTypeIri?: string;
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];
  sortBy?: string;
  limit?: number;
}): object[] {
  const completedVerb = "http://adlnet.gov/expapi/verbs/completed";
  const attemptedVerb = "http://adlnet.gov/expapi/verbs/attempted";
  const targetVerb = opts.verbIri ?? completedVerb;

  const matchBase = buildMatchStage({
    activityTypeIri: opts.activityTypeIri,
    since: opts.since,
    until: opts.until,
    excludeEmails: opts.excludeEmails,
    actorMboxes: opts.actorMboxes,
  });

  return [
    {
      $match: {
        ...(matchBase as { $match: object }).$match,
        "statement.verb.id": { $in: [completedVerb, attemptedVerb, targetVerb] },
      },
    },
    {
      $group: {
        _id: "$statement.actor.mbox",
        actor_name: { $first: "$statement.actor.name" },
        attempts: {
          $sum: {
            $cond: [{ $eq: ["$statement.verb.id", attemptedVerb] }, 1, 0],
          },
        },
        completions: {
          $sum: {
            $cond: [{ $eq: ["$statement.verb.id", completedVerb] }, 1, 0],
          },
        },
        last_activity: { $max: "$statement.timestamp" },
      },
    },
    {
      $addFields: {
        email: "$_id",
        completion_rate: {
          $cond: [
            { $eq: ["$attempts", 0] },
            { $cond: [{ $gt: ["$completions", 0] }, 1.0, 0] },
            { $divide: ["$completions", "$attempts"] },
          ],
        },
        status: {
          $cond: [{ $gt: ["$completions", 0] }, "completed", "incomplete"],
        },
      },
    },
    {
      $sort: opts.sortBy === "least_incomplete"
        ? { completion_rate: -1, last_activity: -1 }
        : { completion_rate: 1, last_activity: -1 },
    },
    { $limit: opts.limit ?? 25 },
    { $project: { _id: 0 } },
  ];
}

function buildAssessmentPerformancePipeline(opts: {
  activityTypeIri?: string;
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];
  sortBy?: string;
  limit?: number;
}): object[] {
  const assessmentType = opts.activityTypeIri ?? "http://adlnet.gov/expapi/activities/assessment";
  const matchStage = buildMatchStage({
    activityTypeIri: assessmentType,
    since: opts.since,
    until: opts.until,
    excludeEmails: opts.excludeEmails,
    actorMboxes: opts.actorMboxes,
  });

  return [
    {
      $match: {
        ...(matchStage as { $match: object }).$match,
        "statement.result.score.raw": { $exists: true },
      },
    },
    {
      $group: {
        _id: "$statement.actor.mbox",
        actor_name: { $first: "$statement.actor.name" },
        attempts: { $sum: 1 },
        avg_score: { $avg: "$statement.result.score.raw" },
        max_score: { $max: "$statement.result.score.raw" },
        min_score: { $min: "$statement.result.score.raw" },
        passes: {
          $sum: { $cond: [{ $eq: ["$statement.result.success", true] }, 1, 0] },
        },
        last_attempt: { $max: "$statement.timestamp" },
      },
    },
    {
      $addFields: {
        email: "$_id",
        pass_rate: {
          $cond: [
            { $eq: ["$attempts", 0] },
            0,
            { $divide: ["$passes", "$attempts"] },
          ],
        },
      },
    },
    {
      $sort: opts.sortBy === "lowest_score"
        ? { avg_score: 1, last_attempt: -1 }
        : { avg_score: -1, last_attempt: -1 },
    },
    { $limit: opts.limit ?? 25 },
    { $project: { _id: 0 } },
  ];
}

function buildEngagementBreadthPipeline(opts: {
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];
  sortBy?: string;
  limit?: number;
}): object[] {
  const matchStage = buildMatchStage({
    since: opts.since,
    until: opts.until,
    excludeEmails: opts.excludeEmails,
    actorMboxes: opts.actorMboxes,
  });

  return [
    matchStage,
    {
      $group: {
        _id: "$statement.object.definition.type",
        event_count: { $sum: 1 },
        unique_learners: { $addToSet: "$statement.actor.mbox" },
        last_activity: { $max: "$statement.timestamp" },
      },
    },
    {
      $addFields: {
        activity_type: "$_id",
        learner_count: { $size: "$unique_learners" },
      },
    },
    {
      $sort: opts.sortBy === "least_active"
        ? { event_count: 1 }
        : { event_count: -1 },
    },
    { $limit: opts.limit ?? 25 },
    { $project: { _id: 0, unique_learners: 0 } },
  ];
}

function buildActivityTrendPipeline(opts: {
  verbIri?: string;
  activityTypeIri?: string;
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];
  interval?: string;
  limit?: number;
}): object[] {
  const matchStage = buildMatchStage({
    verbIri: opts.verbIri,
    activityTypeIri: opts.activityTypeIri,
    since: opts.since,
    until: opts.until,
    excludeEmails: opts.excludeEmails,
    actorMboxes: opts.actorMboxes,
  });

  const dateFormat =
    opts.interval === "daily"
      ? "%Y-%m-%d"
      : opts.interval === "monthly"
      ? "%Y-%m"
      : "%Y-W%V"; // weekly (ISO week)

  return [
    matchStage,
    {
      $group: {
        _id: {
          $dateToString: {
            format: dateFormat,
            date: { $toDate: "$statement.timestamp" },
          },
        },
        event_count: { $sum: 1 },
        unique_learners: { $addToSet: "$statement.actor.mbox" },
      },
    },
    {
      $addFields: {
        period: "$_id",
        learner_count: { $size: "$unique_learners" },
      },
    },
    { $sort: { period: 1 } },
    { $limit: opts.limit ?? 25 },
    { $project: { _id: 0, unique_learners: 0 } },
  ];
}

function buildAtRiskLearnersPipeline(opts: {
  activityTypeIri?: string;
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];
  daysStalled?: number;
  sortBy?: string;
  limit?: number;
}): object[] {
  const daysStalled = opts.daysStalled ?? 7;
  const stallThreshold = new Date(Date.now() - daysStalled * 24 * 60 * 60 * 1000).toISOString();

  const matchStage = buildMatchStage({
    activityTypeIri: opts.activityTypeIri,
    since: opts.since,
    until: opts.until,
    excludeEmails: opts.excludeEmails,
    actorMboxes: opts.actorMboxes,
  });

  return [
    matchStage,
    {
      $group: {
        _id: "$statement.actor.mbox",
        actor_name: { $first: "$statement.actor.name" },
        last_activity: { $max: "$statement.timestamp" },
        completions: {
          $sum: {
            $cond: [
              { $eq: ["$statement.verb.id", "http://adlnet.gov/expapi/verbs/completed"] },
              1,
              0,
            ],
          },
        },
        attempts: {
          $sum: {
            $cond: [
              { $eq: ["$statement.verb.id", "http://adlnet.gov/expapi/verbs/attempted"] },
              1,
              0,
            ],
          },
        },
      },
    },
    {
      $match: {
        completions: 0,
        last_activity: { $lt: stallThreshold },
      },
    },
    {
      $addFields: {
        email: "$_id",
        days_since_activity: {
          $divide: [
            {
              $subtract: [
                { $toLong: "$$NOW" },
                { $toLong: { $toDate: "$last_activity" } },
              ],
            },
            86400000,
          ],
        },
      },
    },
    {
      $sort: opts.sortBy === "least_stalled"
        ? { days_since_activity: 1 }
        : { days_since_activity: -1 },
    },
    { $limit: opts.limit ?? 25 },
    { $project: { _id: 0 } },
  ];
}

function buildTopPerformersPipeline(opts: {
  activityTypeIri?: string;
  since?: string;
  until?: string;
  excludeEmails?: string[];
  actorMboxes?: string[];
  sortBy?: string;
  limit?: number;
}): object[] {
  const matchStage = buildMatchStage({
    activityTypeIri: opts.activityTypeIri,
    since: opts.since,
    until: opts.until,
    excludeEmails: opts.excludeEmails,
    actorMboxes: opts.actorMboxes,
  });

  return [
    {
      $match: {
        ...(matchStage as { $match: object }).$match,
        "statement.result.score.raw": { $exists: true },
      },
    },
    {
      $group: {
        _id: "$statement.actor.mbox",
        actor_name: { $first: "$statement.actor.name" },
        avg_score: { $avg: "$statement.result.score.raw" },
        best_score: { $max: "$statement.result.score.raw" },
        attempts: { $sum: 1 },
        last_activity: { $max: "$statement.timestamp" },
      },
    },
    {
      $addFields: { email: "$_id" },
    },
    {
      $sort: opts.sortBy === "lowest_score"
        ? { avg_score: 1 }
        : { avg_score: -1 },
    },
    { $limit: opts.limit ?? 25 },
    { $project: { _id: 0 } },
  ];
}

// ── Tool registration ─────────────────────────────────────────────────────────

export function registerMeasureTools(
  server: McpServer,
  xapiClient: XAPIClient,
  managementClient: VeracityLRSClient
): void {
  server.tool(
    "measure_workforce_learning",
    "Run workforce learning analytics reports. Choose a report type to get a focused view of training " +
      "completion rates, assessment scores, learner engagement, activity trends, at-risk learners, " +
      "or top performers. Scope reports by activity shortcut, date range, class, or individual.",
    {
      report_type: z
        .enum([
          "training_completion",
          "assessment_performance",
          "engagement_breadth",
          "activity_trend",
          "at_risk_learners",
          "top_performers",
          "raw_pipeline",
        ])
        .describe(
          "Report to run: " +
            "training_completion (who completed vs. attempted), " +
            "assessment_performance (scores, pass rates per learner), " +
            "engagement_breadth (activity counts by type), " +
            "activity_trend (volume over time — daily/weekly/monthly), " +
            "at_risk_learners (started but not finished, stalled N+ days), " +
            "top_performers (ranked by average score), " +
            "raw_pipeline (advanced: pass your own MongoDB aggregation stages)"
        ),
      shortcut: z
        .enum(SHORTCUT_KEYS as [string, ...string[]])
        .optional()
        .describe(
          "Scope the report to a specific activity type — e.g. 'course_completed', 'assessment_passed'"
        ),
      since: z
        .string()
        .optional()
        .describe("Include activity on or after this date — ISO format, e.g. 2026-01-01"),
      until: z
        .string()
        .optional()
        .describe("Include activity on or before this date"),
      interval: z
        .enum(["daily", "weekly", "monthly"])
        .optional()
        .default("weekly")
        .describe("Time grouping for activity_trend report (default: weekly)"),
      days_stalled: z
        .number()
        .int()
        .min(1)
        .optional()
        .default(7)
        .describe(
          "For at_risk_learners: flag learners who haven't been active in this many days (default: 7)"
        ),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(25)
        .describe("Maximum number of results (default 25, max 100)"),
      class_id: z
        .string()
        .optional()
        .describe("Scope report to members of a specific class or cohort by UUID"),
      sort_by: z
        .string()
        .optional()
        .describe(
          "Sort order — varies by report: " +
            "training_completion: most_incomplete (default) | least_incomplete; " +
            "assessment_performance: highest_score (default) | lowest_score; " +
            "engagement_breadth: most_active (default) | least_active; " +
            "at_risk_learners: most_stalled (default) | least_stalled; " +
            "top_performers: highest_score (default) | lowest_score"
        ),
      exclude_emails: z
        .array(z.string())
        .optional()
        .describe("Exclude these email addresses from the report — e.g. test accounts"),
      pipeline: z
        .string()
        .optional()
        .describe(
          "raw_pipeline only: JSON string of a MongoDB aggregation pipeline array — " +
            'e.g. \'[{"$match":{"statement.verb.id":"..."}},{"$limit":10}]\''
        ),
    },
    async ({
      report_type,
      shortcut,
      since,
      until,
      interval,
      days_stalled,
      limit,
      class_id,
      sort_by,
      exclude_emails,
      pipeline,
    }) => {
      try {
        // Resolve verb + activityType from shortcut
        let verbIri: string | undefined;
        let activityTypeIri: string | undefined;
        if (shortcut) {
          const entry = XAPI_SHORTCUTS[shortcut as keyof typeof XAPI_SHORTCUTS];
          verbIri = entry.verb;
          activityTypeIri = entry.activityType;
        }

        // Scope to class members if class_id provided
        let actorMboxes: string[] | undefined;
        if (class_id) {
          try {
            const cls = await managementClient.get<{
              members?: string[];
              [key: string]: unknown;
            }>("/classes", class_id);
            const memberIds: string[] = cls.members ?? [];
            if (memberIds.length > 0) {
              // Fetch learner emails for each member UUID
              const emails: string[] = [];
              for (const memberId of memberIds.slice(0, 200)) {
                try {
                  const learner = await managementClient.get<{ email?: string }>("/learners", memberId);
                  if (learner.email) emails.push(`mailto:${learner.email}`);
                } catch {
                  // skip individual lookup failures
                }
              }
              actorMboxes = emails;
            }
          } catch {
            // class fetch failed — proceed without scoping
          }
        }

        const commonOpts = {
          verbIri,
          activityTypeIri,
          since,
          until,
          excludeEmails: exclude_emails,
          actorMboxes,
          sortBy: sort_by,
          limit: limit ?? 25,
        };

        let aggPipeline: object[];

        switch (report_type) {
          case "training_completion":
            aggPipeline = buildTrainingCompletionPipeline(commonOpts);
            break;
          case "assessment_performance":
            aggPipeline = buildAssessmentPerformancePipeline(commonOpts);
            break;
          case "engagement_breadth":
            aggPipeline = buildEngagementBreadthPipeline(commonOpts);
            break;
          case "activity_trend":
            aggPipeline = buildActivityTrendPipeline({ ...commonOpts, interval: interval ?? "weekly" });
            break;
          case "at_risk_learners":
            aggPipeline = buildAtRiskLearnersPipeline({
              ...commonOpts,
              daysStalled: days_stalled ?? 7,
            });
            break;
          case "top_performers":
            aggPipeline = buildTopPerformersPipeline(commonOpts);
            break;
          case "raw_pipeline": {
            if (!pipeline) {
              return {
                content: [
                  {
                    type: "text" as const,
                    text: JSON.stringify(
                      { error: "raw_pipeline requires the 'pipeline' parameter — a JSON array of MongoDB aggregation stages." },
                      null,
                      2
                    ),
                  },
                ],
              };
            }
            try {
              aggPipeline = JSON.parse(pipeline) as object[];
            } catch {
              return {
                content: [
                  {
                    type: "text" as const,
                    text: JSON.stringify({ error: "Could not parse 'pipeline' as JSON. Expected a JSON array." }, null, 2),
                  },
                ],
              };
            }
            break;
          }
          default:
            aggPipeline = [];
        }

        const results = await xapiClient.aggregate(aggPipeline);

        const output = {
          report_type,
          filters: {
            shortcut: shortcut ?? null,
            since: since ?? null,
            until: until ?? null,
            class_id: class_id ?? null,
            excluded_emails: exclude_emails ?? [],
            ...(report_type === "activity_trend" ? { interval: interval ?? "weekly" } : {}),
            ...(report_type === "at_risk_learners" ? { days_stalled: days_stalled ?? 7 } : {}),
          },
          count: results.length,
          results,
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
