import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { homedir } from "node:os";
import type { ProfilesConfig, ResolvedConfig, XAPIConfig, LogLevel } from "./types.js";

const PROFILES_PATH = resolve(homedir(), ".veracity-lrs", "profiles.json");

function checkFilePermissions(filePath: string): void {
  try {
    const stats = statSync(filePath);
    const mode = stats.mode & 0o777;
    // Warn if group or others can read the file
    if (mode & 0o044) {
      console.error(
        `[veracity-lrs] WARNING: ${filePath} is readable by other users (mode ${mode.toString(8)}). ` +
          `Run: chmod 600 "${filePath}"`
      );
    }
  } catch {
    // File doesn't exist or can't stat — that's fine
  }
}

function loadProfiles(path: string): ProfilesConfig | null {
  try {
    const raw = readFileSync(path, "utf-8");
    const parsed = JSON.parse(raw) as ProfilesConfig;
    if (!parsed.profiles || typeof parsed.profiles !== "object") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;

function resolveRuntimeOptions(): {
  allowWrites: boolean;
  logLevel: import("./types.js").LogLevel;
  requestTimeoutMs: number;
} {
  const allowWrites = process.env.VERACITY_ENABLE_WRITE_TOOLS === "true";

  const rawLevel = (process.env.VERACITY_LOG_LEVEL ?? "info").toLowerCase();
  const logLevel: import("./types.js").LogLevel =
    rawLevel === "none" ? "none" : rawLevel === "debug" ? "debug" : "info";

  const rawTimeout = parseInt(process.env.VERACITY_REQUEST_TIMEOUT_MS ?? "", 10);
  const requestTimeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_TIMEOUT_MS;

  return { allowWrites, logLevel, requestTimeoutMs };
}

/**
 * Derives the xAPI base URL from the management URL.
 * Management: https://host/api/{slug}  →  xAPI: https://host/{slug}/xapi
 */
function deriveXapiUrl(managementUrl: string): string | undefined {
  const match = managementUrl.match(/^(https?:\/\/[^/]+)\/api\/([^/]+)\/?$/);
  if (match) {
    return `${match[1]}/${match[2]}/xapi`;
  }
  return undefined;
}

function resolveXapiConfig(
  xapiUrlOverride: string | undefined,
  xapiKey: string | undefined,
  xapiSecret: string | undefined,
  managementUrl: string
): XAPIConfig | undefined {
  const key = xapiKey?.trim();
  const secret = xapiSecret?.trim();
  if (!key || !secret) return undefined;

  const url = (xapiUrlOverride?.trim() || deriveXapiUrl(managementUrl));
  if (!url) return undefined;

  return { xapiUrl: url, xapiKey: key, xapiSecret: secret };
}

export function resolveConfig(args: string[]): ResolvedConfig {
  const runtime = resolveRuntimeOptions();

  // 1. Check for --profile CLI arg
  const profileIdx = args.indexOf("--profile");
  if (profileIdx !== -1 && args[profileIdx + 1]) {
    const profileName = args[profileIdx + 1];
    checkFilePermissions(PROFILES_PATH);
    const profiles = loadProfiles(PROFILES_PATH);
    if (!profiles) {
      throw new Error(
        `Profile "${profileName}" requested but ${PROFILES_PATH} not found or invalid. ` +
          `Copy profiles.example.json to ${PROFILES_PATH} and configure it.`
      );
    }
    const profile = profiles.profiles[profileName];
    if (!profile) {
      const available = Object.keys(profiles.profiles).join(", ");
      throw new Error(
        `Profile "${profileName}" not found. Available profiles: ${available}`
      );
    }
    if (!profile.url || !profile.apiKey) {
      throw new Error(
        `Profile "${profileName}" is missing required fields (url, apiKey).`
      );
    }
    const xapi = resolveXapiConfig(
      profile.xapiUrl,
      profile.xapiKey,
      profile.xapiSecret,
      profile.url
    );
    return { url: profile.url, apiKey: profile.apiKey, profileName, xapi, ...runtime };
  }

  // 2. Check environment variables
  const envUrl = process.env.VERACITY_LRS_URL;
  const envKey = process.env.VERACITY_LRS_API_KEY;
  if (envUrl && envKey) {
    const xapi = resolveXapiConfig(
      process.env.VERACITY_XAPI_URL,
      process.env.VERACITY_XAPI_KEY,
      process.env.VERACITY_XAPI_SECRET,
      envUrl
    );
    return { url: envUrl, apiKey: envKey, xapi, ...runtime };
  }

  // 3. Check for default profile
  checkFilePermissions(PROFILES_PATH);
  const profiles = loadProfiles(PROFILES_PATH);
  if (profiles?.default) {
    const profile = profiles.profiles[profiles.default];
    if (profile?.url && profile?.apiKey) {
      const xapi = resolveXapiConfig(
        profile.xapiUrl,
        profile.xapiKey,
        profile.xapiSecret,
        profile.url
      );
      return {
        url: profile.url,
        apiKey: profile.apiKey,
        profileName: profiles.default,
        xapi,
        ...runtime,
      };
    }
  }

  throw new Error(
    "No Veracity LRS configuration found. Provide one of:\n" +
      "  1. --profile <name> (uses ~/.veracity-lrs/profiles.json)\n" +
      "  2. VERACITY_LRS_URL and VERACITY_LRS_API_KEY environment variables\n" +
      "  3. A default profile in ~/.veracity-lrs/profiles.json"
  );
}
