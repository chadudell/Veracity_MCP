# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.1.0] — 2026-04-02

### Added
- Read-only mode is now the default. Write tools (`create_learner`, `update_learner`,
  `create_course`, `create_class`, `create_launch`, `create_xapi_key`) are only
  registered when `VERACITY_ENABLE_WRITE_TOOLS=true` is set. Prevents accidental
  mutations from AI-driven workflows.
- `get_connection_info` now reports current write mode: `"mode": "read-only"` or
  `"mode": "read-write"`.
- `src/logger.ts` — structured JSON logger writing to stderr. Logs tool calls,
  HTTP requests, retries, and durations with per-call correlation IDs. Controlled
  via `VERACITY_LOG_LEVEL=none|info|debug` (default: `info`). API keys and secrets
  are always redacted.
- Request timeouts: all `fetch()` calls now use `AbortController` with a 30-second
  default. Override with `VERACITY_REQUEST_TIMEOUT_MS` env var.
- Retry/backoff: requests automatically retry on `429` (rate limited) and `5xx`
  (server error) responses — up to 2 retries, 1s → 2s exponential backoff. Respects
  `Retry-After` header on 429 responses.

### Changed
- All `list_*` tool `search` parameters (which accepted raw MongoDB query JSON) have
  been replaced with specific typed filter fields. The model no longer controls query
  syntax directly.
  - `list_learners`: new `email` and `name` filter params
  - `list_courses` / `list_content`: new `title` filter param
  - `list_classes`: new `title` filter param
  - `list_launches`: new `learner_id` and `content_id` filter params
  - `get_logs`: new `since` and `until` date filter params
- Upstream error messages are now sanitized before being returned through MCP —
  truncated to 150 chars and stripped of patterns that look like stack traces,
  internal paths, or connection strings.

---

## [1.0.1] — 2026-04-02

### Added
- `get_learning_activity` tool — query xAPI statements by activity type, learner,
  date range, and result. Supports 19 SparkLearn-specific shortcuts (courses,
  assessments, events, content, journeys, groups, recommendations) so users never
  need to know a verb IRI.
- `measure_workforce_learning` tool — 6 named workforce analytics reports:
  training completion rate, assessment performance, engagement breadth,
  activity trend, at-risk learners (default: 7-day stall threshold), and
  top performers. Escape hatch for raw MongoDB aggregation pipelines.
- Sorting on all new tools: `newest`, `oldest`, `highest_score`, `lowest_score`,
  `longest_time`, `shortest_time`, `most_stalled`, `most_active`, and more.
- Result filtering: `passed_only`, `failed_only`, `completed_only`, `incomplete_only`.
- `exclude_emails` parameter on all new tools — strip test accounts and admins
  from any query or report.
- `class_id` scoping on `measure_workforce_learning` — limit reports to a class
  or cohort by UUID.
- `src/xapi-vocab.ts` — SparkLearn xAPI vocabulary registry mapping 19 shortcut
  labels to full verb and activity type IRIs. Based on SparkLearn SpecCallGuides.
- `src/xapi-client.ts` — dedicated HTTP client for xAPI endpoints using
  HTTP Basic Auth and X-Experience-API-Version header (separate from management API).
- xAPI credentials (`VERACITY_XAPI_URL`, `VERACITY_XAPI_KEY`, `VERACITY_XAPI_SECRET`)
  supported in `.env`, environment variables, and `~/.veracity-lrs/profiles.json`.
- xAPI URL auto-derived from management URL when `VERACITY_XAPI_URL` is not set
  (replaces `/api/{slug}` pattern with `/{slug}/xapi`).
- `npm run setup` now includes an optional Step 4 for configuring xAPI credentials
  with masked secret input and live connection test.
- xAPI tools degrade gracefully — not registered when credentials are absent,
  no noise for management-only setups.

---

## [1.0.0] — 2026-03-30

### Added
- Initial release: MCP server wrapping the Veracity LRS management API.
- 20 tools across 6 domains: learners, courses & content, classes, launches,
  xAPI access keys, and analytics (dashboards, charts, logs).
- Multi-tenant configuration: env vars for single-tenant, named profiles in
  `~/.veracity-lrs/profiles.json` for teams managing multiple LRS instances.
- `npm run setup` interactive wizard — prompts for LRS URL and API key, tests
  connection live, saves credentials securely, builds the project, and outputs
  the Claude Desktop/Code config snippet.
- Auto-loads `.env` from project root on startup without overwriting shell env vars.
- API keys never logged, never included in tool output or error messages.
- xAPI key passwords redacted in `list_xapi_keys` output.
- File permission warnings for world-readable credential files.
- Transport-agnostic architecture (stdio today, Streamable HTTP path clear for
  SparkLearn Phase 3 remote MCP deployment).
- Git repository initialized; credentials excluded via `.gitignore`.
