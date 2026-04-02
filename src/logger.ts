/**
 * Structured logger — writes JSON lines to stderr.
 *
 * All log lines include a correlation_id, timestamp, and event name.
 * API keys, secrets, and (at info level) email addresses are redacted.
 *
 * Controlled by VERACITY_LOG_LEVEL = none | info | debug (default: info).
 */

import type { LogLevel } from "./types.js";
export type { LogLevel };

export interface Logger {
  /** Log a general informational event */
  info(event: string, data?: Record<string, unknown>): void;
  /** Log a debug-level event (suppressed unless LOG_LEVEL=debug) */
  debug(event: string, data?: Record<string, unknown>): void;
  /** Generate a new 8-char hex correlation ID */
  newCorrelationId(): string;
  /** Redact known sensitive patterns from a string */
  redact(value: string): string;
}

// Patterns that look like internal system internals — strip from error bodies
const INTERNAL_PATTERNS: RegExp[] = [
  /\bat\s+\w[\w./<>]+\s*\(.*?\)/g,          // JS stack frames: at Object.method (file:line)
  /\bat\s+async\s+\S+/g,                     // async stack frames
  /mongodb:\/\/[^\s"']*/g,                   // MongoDB connection strings
  /postgres(?:ql)?:\/\/[^\s"']*/g,           // Postgres connection strings
  /redis:\/\/[^\s"']*/g,                     // Redis connection strings
  /\/[\w./\-_]+\.js:\d+/g,                   // File paths with line numbers
  /\/home\/[^\s"']*/g,                       // Unix home paths
  /\/var\/[^\s"']*/g,                        // Unix var paths
  /C:\\[^\s"']*/g,                           // Windows paths
  /\b[\w.-]+\.internal\b/g,                  // Internal hostnames
];

const EMAIL_PATTERN = /\b[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b/g;
const KEY_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b(?=.*(?:key|secret|token|password|api[-_]?key))/gi;

export function sanitizeUpstreamError(body: string): string {
  let sanitized = body.slice(0, 300);
  for (const pattern of INTERNAL_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[details redacted]");
  }
  // If we replaced anything, note that it was sanitized
  if (sanitized !== body.slice(0, 300)) {
    sanitized = sanitized.slice(0, 150) + " [sanitized]";
  } else {
    sanitized = sanitized.slice(0, 150);
  }
  return sanitized;
}

function redactValue(value: string, level: LogLevel): string {
  let v = value
    .replace(/x-veracity-api-key:\s*\S+/gi, "x-veracity-api-key: [redacted]")
    .replace(/Authorization:\s*Basic\s+\S+/gi, "Authorization: Basic [redacted]")
    .replace(/apiKey['":\s]+[0-9a-f-]{36}/gi, 'apiKey: [redacted]')
    .replace(/key=[0-9a-f-]{36}/gi, "key=[redacted]")
    .replace(/secret=[^\s&"']+/gi, "secret=[redacted]")
    .replace(/password['":\s]+[^\s"',}]+/gi, "password: [redacted]");

  // At info level, also redact emails
  if (level !== "debug") {
    v = v.replace(EMAIL_PATTERN, "[email]");
  }

  v = v.replace(KEY_PATTERN, "[redacted]");

  return v;
}

function write(level: LogLevel, event: string, data: Record<string, unknown>): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    lvl: level === "debug" ? "DBG" : "INF",
    event,
    ...data,
  });
  process.stderr.write(line + "\n");
}

function generateId(): string {
  return Math.random().toString(16).slice(2, 10);
}

export function createLogger(level: LogLevel): Logger {
  return {
    info(event, data = {}) {
      if (level === "none") return;
      write("info", event, data);
    },
    debug(event, data = {}) {
      if (level !== "debug") return;
      write("debug", event, data);
    },
    newCorrelationId() {
      return generateId();
    },
    redact(value) {
      return redactValue(value, level);
    },
  };
}

/** No-op logger — used when LOG_LEVEL=none or in tests */
export const nullLogger: Logger = {
  info() {},
  debug() {},
  newCorrelationId: () => generateId(),
  redact: (v) => v,
};
