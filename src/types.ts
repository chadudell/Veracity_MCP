// Veracity LRS data models and configuration types

// --- Configuration ---

export type LogLevel = "none" | "info" | "debug";

export interface XAPIConfig {
  xapiUrl: string;
  xapiKey: string;
  xapiSecret: string;
}

export interface LRSProfile {
  url: string;
  apiKey: string;
  name: string;
  xapiUrl?: string;
  xapiKey?: string;
  xapiSecret?: string;
}

export interface ProfilesConfig {
  profiles: Record<string, LRSProfile>;
  default?: string;
}

export interface ResolvedConfig {
  url: string;
  apiKey: string;
  profileName?: string;
  xapi?: XAPIConfig;
  allowWrites: boolean;
  logLevel: LogLevel;
  requestTimeoutMs: number;
}

// --- Pagination ---

export interface PaginationParams {
  page?: number;
  limit?: number;
  search?: Record<string, unknown>;
}

export interface ListResponse<T> {
  items: T[];
  page?: number;
  limit?: number;
  total?: number;
}

// --- Learner ---

export interface Learner {
  uuid: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  actor?: Record<string, unknown>;
  verifiedEmail?: boolean;
  [key: string]: unknown;
}

// --- Course ---

export interface Course {
  uuid: string;
  title?: string;
  description?: string;
  url?: string;
  activityID?: string;
  activityType?: string;
  lessons?: string[];
  [key: string]: unknown;
}

// --- Content / Lesson ---

export interface Content {
  uuid: string;
  url?: string;
  title?: string;
  activityID?: string;
  activityType?: string;
  trackInitializeTerminate?: boolean;
  description?: string;
  [key: string]: unknown;
}

// --- Launch ---

export interface Launch {
  uuid?: string;
  learnerId?: string;
  contentId?: string;
  credentials?: {
    username?: string;
    password?: string;
  };
  customData?: Record<string, unknown>;
  courseContext?: string;
  [key: string]: unknown;
}

// --- Class ---

export interface LRSClass {
  uuid: string;
  title?: string;
  assignments?: string[];
  members?: string[];
  [key: string]: unknown;
}

// --- xAPI Access Key ---

export interface XAPIAccessKey {
  uuid?: string;
  name?: string;
  key?: string;
  username?: string;
  password?: string;
  permission?: string;
  [key: string]: unknown;
}

// --- API Key ---

export interface APIKey {
  uuid?: string;
  name?: string;
  key?: string;
  permission?: string;
  [key: string]: unknown;
}

// --- Upstream ---

export interface Upstream {
  uuid?: string;
  description?: string;
  endpoint?: string;
  username?: string;
  password?: string;
  enabled?: boolean;
  [key: string]: unknown;
}

// --- Embeddable Chart ---

export interface EmbeddableChart {
  uuid?: string;
  [key: string]: unknown;
}

// --- Embeddable Dashboard ---

export interface EmbeddableDashboard {
  uuid?: string;
  [key: string]: unknown;
}

// --- Log ---

export interface ClientLog {
  uuid?: string;
  [key: string]: unknown;
}

// --- Plugin ---

export interface Plugin {
  uuid?: string;
  display?: string;
  pluginName?: string;
  active?: boolean;
  state?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  [key: string]: unknown;
}
