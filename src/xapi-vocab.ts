/**
 * SparkLearn xAPI Vocabulary Registry
 *
 * Maps human-readable shortcut labels to xAPI verb + activity type IRIs.
 * Based on SparkLearn SpecCallGuides. Tool users never see IRIs — they
 * speak in the same terms as an ops director or learning professional.
 *
 * To add a new event type: add an entry to XAPI_SHORTCUTS below.
 */

export interface VocabEntry {
  /** Human-readable description of what this shortcut means */
  description: string;
  /** Full xAPI verb IRI */
  verb: string;
  /** xAPI activity type IRI (optional — some verbs apply across types) */
  activityType?: string;
}

export const XAPI_SHORTCUTS = {
  // ── Courses & Curriculum ────────────────────────────────────────────────
  course_started: {
    description: "Learner starts a course",
    verb: "http://adlnet.gov/expapi/verbs/launched",
    activityType: "http://adlnet.gov/expapi/activities/course",
  },
  course_completed: {
    description: "Learner completes a course",
    verb: "http://adlnet.gov/expapi/verbs/completed",
    activityType: "http://adlnet.gov/expapi/activities/course",
  },
  course_assigned: {
    description: "Course is assigned to a learner",
    verb: "https://w3id.org/xapi/acrossx/verbs/was-assigned",
    activityType: "http://adlnet.gov/expapi/activities/course",
  },

  // ── Learning Journeys ───────────────────────────────────────────────────
  journey_started: {
    description: "Learner views / starts a learning journey",
    verb: "http://adlnet.gov/expapi/verbs/launched",
    activityType: "https://w3id.org/xapi/acrossx/activities/learning-plan",
  },
  journey_completed: {
    description: "Learner completes a learning journey",
    verb: "http://adlnet.gov/expapi/verbs/completed",
    activityType: "https://w3id.org/xapi/acrossx/activities/learning-plan",
  },

  // ── Assessments & Quizzes ───────────────────────────────────────────────
  assessment_attempted: {
    description: "Learner begins an attempt at a quiz or test",
    verb: "http://adlnet.gov/expapi/verbs/attempted",
    activityType: "http://adlnet.gov/expapi/activities/assessment",
  },
  assessment_completed: {
    description: "Learner submits / completes a quiz or test",
    verb: "http://adlnet.gov/expapi/verbs/completed",
    activityType: "http://adlnet.gov/expapi/activities/assessment",
  },
  assessment_passed: {
    description: "Learner passes a quiz or test",
    verb: "http://adlnet.gov/expapi/verbs/passed",
    activityType: "http://adlnet.gov/expapi/activities/assessment",
  },
  assessment_failed: {
    description: "Learner fails a quiz or test",
    verb: "http://adlnet.gov/expapi/verbs/failed",
    activityType: "http://adlnet.gov/expapi/activities/assessment",
  },
  question_answered: {
    description: "Learner answers a question",
    verb: "http://adlnet.gov/expapi/verbs/answered",
    activityType: "http://adlnet.gov/expapi/activities/question",
  },

  // ── Events & Live Learning ──────────────────────────────────────────────
  event_joined: {
    description: "Learner joins a virtual event or meeting",
    verb: "http://adlnet.gov/expapi/verbs/launched",
    activityType: "http://activitystrea.ms/schema/1.0/event",
  },
  event_attended: {
    description: "Learner attended a virtual event (≥5 minutes)",
    verb: "http://adlnet.gov/expapi/verbs/attended",
    activityType: "http://activitystrea.ms/schema/1.0/event",
  },
  event_completed: {
    description: "Learner completed a virtual event",
    verb: "http://adlnet.gov/expapi/verbs/completed",
    activityType: "http://activitystrea.ms/schema/1.0/event",
  },

  // ── Content & Engagement ────────────────────────────────────────────────
  content_opened: {
    description: "Learner opens a learning object or article",
    verb: "http://adlnet.gov/expapi/verbs/launched",
    activityType: "http://activitystrea.ms/schema/1.0/article",
  },
  flashcard_flipped: {
    description: "Learner flips a flash card",
    verb: "http://adlnet.gov/expapi/verbs/interacted",
    activityType: "https://w3id.org/xapi/flashcards/activity-types/flashcard",
  },
  glossary_viewed: {
    description: "Learner views a glossary term",
    verb: "http://id.tincanapi.com/verb/viewed",
    activityType: "http://id.tincanapi.com/activitytype/vocabulary-word",
  },
  prompt_responded: {
    description: "Learner responds to a system prompt or survey question",
    verb: "http://adlnet.gov/expapi/verbs/responded",
    activityType: "http://adlnet.gov/expapi/activities/question",
  },

  // ── Social & Community ──────────────────────────────────────────────────
  group_joined: {
    description: "Learner joins a group or community",
    verb: "http://activitystrea.ms/schema/1.0/join",
    activityType: "http://activitystrea.ms/schema/1.0/group",
  },
  recommendation_received: {
    description: "Learner receives a content recommendation",
    verb: "http://activitystrea.ms/schema/1.0/receive",
    activityType: "http://xapi.gowithfloat.net/activitytype/recommendation",
  },
} as const satisfies Record<string, VocabEntry>;

export type Shortcut = keyof typeof XAPI_SHORTCUTS;

export const SHORTCUT_KEYS = Object.keys(XAPI_SHORTCUTS) as Shortcut[];

/** Reverse-lookup: given a verb IRI, return its friendly display name */
const VERB_LABELS: Record<string, string> = {
  "http://adlnet.gov/expapi/verbs/launched":    "started",
  "http://adlnet.gov/expapi/verbs/completed":   "completed",
  "http://adlnet.gov/expapi/verbs/passed":      "passed",
  "http://adlnet.gov/expapi/verbs/failed":      "failed",
  "http://adlnet.gov/expapi/verbs/attempted":   "attempted",
  "http://adlnet.gov/expapi/verbs/experienced": "experienced",
  "http://adlnet.gov/expapi/verbs/interacted":  "interacted with",
  "http://adlnet.gov/expapi/verbs/answered":    "answered",
  "http://adlnet.gov/expapi/verbs/attended":    "attended",
  "http://adlnet.gov/expapi/verbs/responded":   "responded to",
  "http://adlnet.gov/expapi/verbs/scored":      "scored",
  "http://adlnet.gov/expapi/verbs/voided":      "voided",
  "http://id.tincanapi.com/verb/viewed":        "viewed",
  "https://w3id.org/xapi/acrossx/verbs/was-assigned": "was assigned",
  "http://activitystrea.ms/schema/1.0/join":    "joined",
  "http://activitystrea.ms/schema/1.0/receive": "received",
};

/** Reverse-lookup: given an activityType IRI, return a friendly category label */
const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  "http://adlnet.gov/expapi/activities/course":       "course",
  "http://adlnet.gov/expapi/activities/assessment":   "assessment",
  "http://adlnet.gov/expapi/activities/question":     "question",
  "https://w3id.org/xapi/acrossx/activities/learning-plan": "learning journey",
  "http://activitystrea.ms/schema/1.0/event":         "event",
  "http://activitystrea.ms/schema/1.0/article":       "content",
  "http://activitystrea.ms/schema/1.0/group":         "group",
  "https://w3id.org/xapi/flashcards/activity-types/flashcard": "flashcard",
  "http://id.tincanapi.com/activitytype/vocabulary-word": "glossary term",
  "http://xapi.gowithfloat.net/activitytype/recommendation": "recommendation",
};

export function verbLabel(iri: string): string {
  return VERB_LABELS[iri] ?? iri.split("/").pop() ?? iri;
}

export function activityTypeLabel(iri: string): string {
  return ACTIVITY_TYPE_LABELS[iri] ?? iri.split("/").pop() ?? iri;
}
