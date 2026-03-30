# Veracity LRS MCP Server

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io) server that connects AI assistants — Claude, Copilot, and others — to a [Veracity Learning Record Store](https://lrs.io). Query learners, courses, classes, launches, and analytics directly from your AI workflow, without logging into the LRS dashboard.

Built by [Float](https://gowithfloat.com) for the [SparkLearn](https://gowithsparklearn.com) platform.

---

## Prerequisites

- **Node.js 18+** — [nodejs.org](https://nodejs.org)
- A running **Veracity LRS** instance (cloud or on-premises)
- A **management API key** for your LRS (see [Getting an API Key](#getting-an-api-key))
- **Claude Desktop** or **Claude Code** (CLI)

---

## Quick Start

```bash
git clone <repo-url>
cd veracity-lrs-mcp-server
npm run setup
```

The setup wizard will:
1. Ask for your LRS URL and API key
2. Test the connection live
3. Save credentials locally (never committed to git)
4. Build the server
5. Print the exact config snippet to add to Claude

**That's it.** Follow the printed instructions to add the snippet to your Claude config and restart Claude Desktop.

---

## Getting an API Key

1. Log into your Veracity LRS dashboard
2. Navigate to your LRS → **All Management Tools** → **API Keys**
3. Click the green button to create a new key
4. Choose a name and permission level:
   - `lrs.api.**.read` — read-only (safe default for querying)
   - `lrs.api.*` — full access (required for create/update tools)
5. Copy the UUID — that's your API key

> **Note:** This is the *management API key* (UUID in the `x-veracity-api-key` header), not an xAPI access key (which uses Basic Auth username/password for statement endpoints).

---

## Manual Setup (no wizard)

For CI environments or scripted installs, skip the wizard and configure via environment variables:

```bash
npm install
npm run build

export VERACITY_LRS_URL="https://yourhost.lrs.io/api/your-lrs-name"
export VERACITY_LRS_API_KEY="your-uuid-api-key"
node build/index.js
```

Or create a `.env` file in the project root (already in `.gitignore`):

```bash
VERACITY_LRS_URL=https://yourhost.lrs.io/api/your-lrs-name
VERACITY_LRS_API_KEY=your-uuid-api-key
```

> The server reads `.env` automatically on startup.

---

## Multi-Tenant: Managing Multiple LRS Instances

For teams working with multiple customers or environments, use named profiles instead of env vars.

**Run setup once per LRS:**
```bash
npm run setup   # profile: "client-a"
npm run setup   # profile: "client-b"
```

Profiles are stored in `~/.veracity-lrs/profiles.json` (permissions locked to `600`):

```json
{
  "profiles": {
    "client-a": {
      "url": "https://client-a.lrs.io/api/main",
      "apiKey": "uuid-for-client-a",
      "name": "Client A Production"
    },
    "client-b": {
      "url": "https://client-b.lrs.io/api/main",
      "apiKey": "uuid-for-client-b",
      "name": "Client B Staging"
    }
  },
  "default": "client-a"
}
```

**Switch profiles in Claude config:**
```json
{
  "mcpServers": {
    "veracity-lrs": {
      "command": "node",
      "args": ["/path/to/veracity-lrs-mcp-server/build/index.js", "--profile", "client-b"]
    }
  }
}
```

---

## Adding to Claude

### Claude Desktop

Edit your Claude Desktop config file:

| Platform | Config file path |
|----------|-----------------|
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

Merge the `mcpServers` block printed by the setup wizard. Then **fully quit and reopen** Claude Desktop.

### Claude Code (CLI)

Add to your settings file:

```bash
# Global (all projects)
~/.claude/settings.json

# Project-level (this project only)
.claude/settings.json
```

Example:
```json
{
  "mcpServers": {
    "veracity-lrs": {
      "command": "node",
      "args": ["/absolute/path/to/veracity-lrs-mcp-server/build/index.js"],
      "env": {
        "VERACITY_LRS_URL": "https://yourhost.lrs.io/api/your-lrs-name",
        "VERACITY_LRS_API_KEY": "your-uuid-api-key"
      }
    }
  }
}
```

---

## Available Tools (20 total)

### Learners
| Tool | Description |
|------|-------------|
| `list_learners` | Search/list learners with pagination and filtering |
| `get_learner` | Get a specific learner by UUID |
| `create_learner` | Create a new learner |
| `update_learner` | Update learner details |

### Courses & Content
| Tool | Description |
|------|-------------|
| `list_courses` | Search/list courses |
| `get_course` | Get course details with associated lessons |
| `create_course` | Create a new course |
| `list_content` | List content items (lessons) |
| `get_content` | Get a specific content item |

### Classes
| Tool | Description |
|------|-------------|
| `list_classes` | List classes |
| `get_class` | Get class with members and course assignments |
| `create_class` | Create a class with members/assignments |

### Launches
| Tool | Description |
|------|-------------|
| `list_launches` | List/search content launch sessions |
| `create_launch` | Launch content for a learner |

### xAPI Keys
| Tool | Description |
|------|-------------|
| `list_xapi_keys` | List xAPI access keys (passwords redacted in output) |
| `create_xapi_key` | Create a new xAPI access key |

### Analytics & Logs
| Tool | Description |
|------|-------------|
| `list_dashboards` | List embeddable dashboards |
| `list_charts` | List embeddable charts |
| `get_logs` | View client logs |

### Connection
| Tool | Description |
|------|-------------|
| `get_connection_info` | Show current LRS URL and profile name (never the API key) |

---

## Search Queries

All `list_*` tools accept an optional `search` parameter using MongoDB query syntax (as a JSON string):

```
# Find learners by email
{"email": "jane@example.com"}

# Find courses matching "safety" (case-insensitive)
{"title": {"$regex": "safety", "$options": "i"}}

# Find launches for a specific learner
{"learnerId": "uuid-here"}
```

---

## Security

- **API keys are never logged** or included in tool responses/errors
- **xAPI key passwords are redacted** to `***REDACTED***` in `list_xapi_keys` output
- **`.env` and `profiles.json` are in `.gitignore`** — credentials stay off version control
- **File permission warnings** if `profiles.json` is readable by other users
- **HTTPS warning** if you configure an HTTP endpoint
- **`chmod 600`** applied automatically to `~/.veracity-lrs/profiles.json` by the setup script

---

## Architecture

The server uses a **transport-agnostic design** so the same tool code runs in multiple deployment modes:

```
src/
├── index.ts        ← stdio transport (Claude Code/Desktop)
├── server.ts       ← MCP server + tool registration (no transport logic)
├── config.ts       ← env var / profile loading and validation
├── client.ts       ← Veracity LRS HTTP client
├── types.ts        ← TypeScript interfaces for all LRS models
└── tools/
    ├── learners.ts
    ├── courses.ts
    ├── classes.ts
    ├── launches.ts
    ├── keys.ts
    └── analytics.ts
```

**Adding Streamable HTTP transport** (for remote/cloud deployments) means adding a single new entry point file — no changes to tool logic or the client.

---

## Contributing

### Useful commands

```bash
npm run setup      # Interactive credential setup
npm run build      # Compile TypeScript → build/
npm run dev        # Watch mode (recompiles on save)
npm start          # Run the compiled server
```

### Adding a new tool

1. Add the tool function to the appropriate file in `src/tools/`
2. Register it via the `server.tool(...)` call (Zod schema + handler)
3. Run `npm run build` and test

---

## Veracity LRS API Reference

- [LRS Management API docs](https://lrs.io/docs/manual/api/)
- [Admin API (Enterprise on-prem)](https://app.swaggerhub.com/apis-docs/rchadwic/LRSAdminAPI/1.0.0)
- [API key setup guide](https://veracitytech.zohodesk.com/portal/en/kb/articles/lrs-api#API_Keys)
- [xAPI spec (ADL)](https://github.com/adlnet/xAPI-Spec)
