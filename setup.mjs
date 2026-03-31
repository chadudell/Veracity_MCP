#!/usr/bin/env node
/**
 * Veracity LRS MCP Server — Interactive Setup
 * Run: npm run setup
 *
 * Guides you through connecting to your Veracity LRS instance.
 * No credentials are stored in this project directory or committed to git.
 */

import * as readline from "node:readline";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── Colours ──────────────────────────────────────────────────────────────────
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
};
const bold = (s) => `${c.bold}${s}${c.reset}`;
const dim = (s) => `${c.dim}${s}${c.reset}`;
const green = (s) => `${c.green}${s}${c.reset}`;
const yellow = (s) => `${c.yellow}${s}${c.reset}`;
const red = (s) => `${c.red}${s}${c.reset}`;
const cyan = (s) => `${c.cyan}${s}${c.reset}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function print(msg = "") {
  process.stdout.write(msg + "\n");
}

// For non-TTY (piped/CI): read all stdin lines upfront
let _pipeLines = null;
async function getPipeLines() {
  if (_pipeLines !== null) return _pipeLines;
  _pipeLines = [];
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  _pipeLines = Buffer.concat(chunks)
    .toString("utf-8")
    .split("\n")
    .map((l) => l.trim());
  return _pipeLines;
}

// Single shared readline interface for TTY mode
const rl = process.stdin.isTTY
  ? readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  : null;

function prompt(question, defaultValue) {
  const suffix = defaultValue ? dim(` [${defaultValue}]: `) : ": ";
  if (!process.stdin.isTTY) {
    return getPipeLines().then((lines) => {
      const answer = (lines.shift() ?? "").trim() || defaultValue || "";
      process.stdout.write(question + suffix + answer + "\n");
      return answer;
    });
  }
  return new Promise((resolve) => {
    rl.question(question + suffix, (answer) => {
      resolve(answer.trim() || defaultValue || "");
    });
  });
}

function promptSecret(question) {
  // If not a real TTY (piped/CI), fall back to piped readline (no masking)
  if (!process.stdin.isTTY) {
    return prompt(question);
  }
  return new Promise((resolve) => {
    process.stdout.write(question + ": ");
    const chars = [];
    // Pause the shared readline so raw mode can take over stdin
    if (rl) rl.pause();
    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 13 || byte === 10) {
          // Enter
          process.stdin.setRawMode(false);
          process.stdin.removeListener("data", onData);
          process.stdout.write("\n");
          if (rl) rl.resume();
          resolve(chars.join(""));
        } else if (byte === 127 || byte === 8) {
          // Backspace
          if (chars.length > 0) {
            chars.pop();
            process.stdout.write("\b \b");
          }
        } else if (byte === 3) {
          // Ctrl+C
          process.stdout.write("\n");
          process.exit(0);
        } else {
          chars.push(String.fromCharCode(byte));
          process.stdout.write("*");
        }
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
  });
}

function promptChoice(question, choices, defaultChoice) {
  const choiceStr = choices
    .map((c, i) => (c === defaultChoice ? bold(c) : c))
    .join(" / ");
  return prompt(`${question} (${choiceStr})`, defaultChoice);
}

async function testConnection(url, apiKey) {
  try {
    const res = await fetch(`${url}/learners?limit=1`, {
      headers: {
        "x-veracity-api-key": apiKey,
        Accept: "application/json",
      },
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  }
}

async function testXapiConnection(xapiUrl, key, secret) {
  try {
    const auth = Buffer.from(`${key}:${secret}`).toString("base64");
    const res = await fetch(`${xapiUrl}/statements?limit=1`, {
      headers: {
        Authorization: `Basic ${auth}`,
        "X-Experience-API-Version": "1.0.3",
        Accept: "application/json",
      },
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  }
}

/** Derive xAPI URL from management URL: https://host/api/{slug} → https://host/{slug}/xapi */
function deriveXapiUrl(managementUrl) {
  const m = managementUrl.match(/^(https?:\/\/[^/]+)\/api\/([^/]+)\/?$/);
  return m ? `${m[1]}/${m[2]}/xapi` : "";
}

function claudeDesktopConfigPath() {
  const platform = os.platform();
  if (platform === "darwin") {
    return path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "Claude",
      "claude_desktop_config.json"
    );
  } else if (platform === "win32") {
    return path.join(
      process.env.APPDATA || os.homedir(),
      "Claude",
      "claude_desktop_config.json"
    );
  } else {
    return path.join(os.homedir(), ".config", "Claude", "claude_desktop_config.json");
  }
}

function buildSnippet(mode, url, profileName) {
  const serverPath = path.join(__dirname, "build", "index.js");
  if (mode === "env") {
    return {
      snippet: JSON.stringify(
        {
          mcpServers: {
            "veracity-lrs": {
              command: "node",
              args: [serverPath],
              env: {
                VERACITY_LRS_URL: url,
                VERACITY_LRS_API_KEY: "<your-api-key>",
              },
            },
          },
        },
        null,
        2
      ),
      note: "Replace <your-api-key> with your actual API key in the config.",
    };
  } else {
    return {
      snippet: JSON.stringify(
        {
          mcpServers: {
            "veracity-lrs": {
              command: "node",
              args: [serverPath, "--profile", profileName],
            },
          },
        },
        null,
        2
      ),
      note: `Credentials are read from ~/.veracity-lrs/profiles.json (profile: "${profileName}").`,
    };
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  print();
  print(bold("╔══════════════════════════════════════════════════╗"));
  print(bold("║     Veracity LRS MCP Server — Setup Wizard       ║"));
  print(bold("╚══════════════════════════════════════════════════╝"));
  print();
  print("This wizard connects the MCP server to your Veracity LRS instance.");
  print(dim("Your credentials are never committed to git or shared with others."));
  print();

  // ── Step 1: LRS URL ──────────────────────────────────────────────────────
  print(bold("Step 1: LRS Endpoint"));
  print(
    dim(
      "Enter your Veracity LRS management API URL.\n" +
        "Pattern: https://{host}/api/{lrs-name}  (no trailing slash)\n" +
        "Example: https://veracity.gowithfloat.net/api/sparklearn-dev\n" +
        "Not sure? In your LRS dashboard, copy the URL and add /api/{your-lrs-slug}"
    )
  );
  print();

  let url = "";
  while (true) {
    url = await prompt(cyan("LRS URL"));
    url = url.replace(/\/+$/, ""); // strip trailing slash

    if (!url) {
      print(red("  URL is required."));
      continue;
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      print(red("  URL must start with https:// (or http:// for local dev)."));
      continue;
    }
    if (url.startsWith("http://")) {
      print(
        yellow(
          "  Warning: Using HTTP — your API key will be sent unencrypted."
        )
      );
    }
    break;
  }

  // ── Step 2: API Key ──────────────────────────────────────────────────────
  print();
  print(bold("Step 2: API Key"));
  print(
    dim(
      "Find this in your LRS dashboard:\n" +
        "  All Management Tools → API Keys → Create / copy the UUID key\n" +
        "  (This is the management API key, not an xAPI access key)"
    )
  );
  print();

  let apiKey = "";
  while (true) {
    apiKey = await promptSecret(cyan("API Key"));

    if (!apiKey) {
      print(red("  API key is required."));
      continue;
    }
    if (apiKey.length < 10) {
      print(red("  That doesn't look like a valid API key (too short)."));
      continue;
    }
    break;
  }

  // ── Step 3: Test connection ──────────────────────────────────────────────
  print();
  process.stdout.write("  Testing connection... ");
  let testResult = await testConnection(url, apiKey);

  if (!testResult.ok) {
    let hint = "";
    if (testResult.status === 401) {
      hint =
        "  → 401: Invalid API key for this LRS. Check that the key was\n" +
        "    created for this specific LRS (not a different one on the\n" +
        "    same server), and that it has at least read permission.";
    } else if (testResult.status === 403) {
      hint =
        "  → 403: Key is valid but lacks permission. Ensure the key has\n" +
        '    at least "lrs.api.**.read" permission level.';
    } else if (testResult.status === 0) {
      hint = `  → Network error: ${testResult.error}\n    Check the URL is reachable.`;
    } else {
      hint = `  → HTTP ${testResult.status}. Check the URL path is correct.`;
    }
    print(red("✗ Failed"));
    print();
    print(red(hint));
    print();

    const retry = await promptChoice("Try different credentials?", ["yes", "no"], "yes");
    if (retry !== "yes" && retry !== "y") {
      print(yellow("\nSetup aborted. Re-run `npm run setup` when ready."));
      process.exit(0);
    }

    print();
    print(dim("Enter updated credentials:"));
    url = (await prompt(cyan("LRS URL"), url)).replace(/\/+$/, "");
    apiKey = await promptSecret(cyan("API Key"));

    process.stdout.write("  Re-testing connection... ");
    testResult = await testConnection(url, apiKey);

    if (!testResult.ok) {
      print(red("✗ Still failing."));
      print();
      print(
        yellow(
          "Setup saved your inputs but could not verify the connection.\n" +
            "You can continue and fix credentials later."
        )
      );
    } else {
      print(green("✓ Connected"));
    }
  } else {
    print(green("✓ Connected"));
  }

  // ── Step 4: Storage method ───────────────────────────────────────────────
  print();
  print(bold("Step 3: How should credentials be stored?"));
  print();
  print(`  ${bold("1. .env file")} ${dim("(recommended for single LRS / personal use)")}`);
  print(
    dim(
      "     Writes VERACITY_LRS_URL and VERACITY_LRS_API_KEY to a .env file\n" +
        "     in this project directory. The file is already in .gitignore."
    )
  );
  print();
  print(`  ${bold("2. Profile")} ${dim("(recommended for teams or multiple LRS instances)")}`);
  print(
    dim(
      "     Adds a named profile to ~/.veracity-lrs/profiles.json.\n" +
        "     Switch between LRS instances with --profile <name>."
    )
  );
  print();

  const storageChoice = await prompt(
    cyan("Choice (1 or 2)"),
    "1"
  );
  const useProfile = storageChoice.trim() === "2";

  let profileName = "default";
  if (useProfile) {
    print();
    print(
      dim(
        'Profile name is used with the --profile flag (e.g. "sparklearn-dev", "client-acme").\n' +
          'Use "default" to make this the default connection.'
      )
    );
    profileName = await prompt(cyan("Profile name"), "default");
    if (!profileName) profileName = "default";
  }

  // ── Step 4: xAPI Credentials (optional) ─────────────────────────────────
  print();
  print(bold("Step 4: xAPI Credentials (optional)"));
  print();
  print(
    dim(
      "These enable learning activity and analytics tools (get_learning_activity,\n" +
        "measure_workforce_learning). Skip this step if you don't have xAPI credentials\n" +
        "yet — you can run npm run setup again later to add them."
    )
  );
  print();

  const wantXapi = await promptChoice(
    cyan("Do you have xAPI credentials to configure?"),
    ["yes", "no"],
    "no"
  );

  let xapiUrl = "";
  let xapiKey = "";
  let xapiSecret = "";

  if (wantXapi === "yes" || wantXapi === "y") {
    print();
    const derivedXapiUrl = deriveXapiUrl(url);
    print(
      dim(
        "xAPI URL pattern: https://{host}/{lrs-slug}/xapi\n" +
          (derivedXapiUrl ? `  Derived from your LRS URL: ${derivedXapiUrl}` : "")
      )
    );
    print();

    xapiUrl = (await prompt(cyan("xAPI URL"), derivedXapiUrl)).replace(/\/+$/, "");
    xapiKey = await prompt(cyan("xAPI Key (username)"));
    xapiSecret = await promptSecret(cyan("xAPI Secret (password)"));

    if (xapiUrl && xapiKey && xapiSecret) {
      process.stdout.write("  Testing xAPI connection... ");
      const xapiTest = await testXapiConnection(xapiUrl, xapiKey, xapiSecret);
      if (!xapiTest.ok) {
        let hint = "";
        if (xapiTest.status === 401) {
          hint = "  → 401: Invalid key/secret combination for this LRS.";
        } else if (xapiTest.status === 0) {
          hint = `  → Network error: ${xapiTest.error}`;
        } else {
          hint = `  → HTTP ${xapiTest.status}. Check the URL is correct.`;
        }
        print(red("✗ Failed"));
        print(red(hint));
        print(yellow("  xAPI credentials saved but could not be verified."));
      } else {
        print(green("✓ Connected"));
      }
    }
  }

  // ── Step 5: Write credentials ────────────────────────────────────────────
  print();
  if (!useProfile) {
    // Write .env
    const envPath = path.join(__dirname, ".env");
    let envContent =
      `# Veracity LRS MCP Server configuration\n` +
      `# Generated by setup.mjs — DO NOT COMMIT\n` +
      `VERACITY_LRS_URL=${url}\n` +
      `VERACITY_LRS_API_KEY=${apiKey}\n`;
    if (xapiUrl && xapiKey && xapiSecret) {
      envContent +=
        `\n# xAPI credentials (for learning activity and analytics tools)\n` +
        `VERACITY_XAPI_URL=${xapiUrl}\n` +
        `VERACITY_XAPI_KEY=${xapiKey}\n` +
        `VERACITY_XAPI_SECRET=${xapiSecret}\n`;
    }
    fs.writeFileSync(envPath, envContent, { mode: 0o600 });
    print(green(`  ✓ Credentials written to .env`));
  } else {
    // Write to ~/.veracity-lrs/profiles.json
    const profilesDir = path.join(os.homedir(), ".veracity-lrs");
    const profilesPath = path.join(profilesDir, "profiles.json");
    const tmpPath = profilesPath + ".tmp";

    if (!fs.existsSync(profilesDir)) {
      fs.mkdirSync(profilesDir, { mode: 0o700, recursive: true });
    }

    let profiles = { profiles: {}, default: profileName };
    if (fs.existsSync(profilesPath)) {
      try {
        profiles = JSON.parse(fs.readFileSync(profilesPath, "utf-8"));
      } catch {
        // malformed — start fresh
      }
    }

    const profileEntry = { url, apiKey, name: profileName };
    if (xapiUrl && xapiKey && xapiSecret) {
      Object.assign(profileEntry, { xapiUrl, xapiKey, xapiSecret });
    }
    profiles.profiles[profileName] = profileEntry;
    if (!profiles.default) profiles.default = profileName;

    // Atomic write
    fs.writeFileSync(tmpPath, JSON.stringify(profiles, null, 2) + "\n", {
      mode: 0o600,
    });
    fs.renameSync(tmpPath, profilesPath);
    fs.chmodSync(profilesPath, 0o600);

    print(green(`  ✓ Profile "${profileName}" written to ${profilesPath}`));
    print(dim(`  File permissions set to 600 (owner read/write only).`));
  }

  // ── Step 6: Build if needed ──────────────────────────────────────────────
  print();
  const needsInstall = !fs.existsSync(path.join(__dirname, "node_modules"));
  const needsBuild = !fs.existsSync(path.join(__dirname, "build", "index.js"));

  if (needsInstall) {
    process.stdout.write("  Installing dependencies... ");
    try {
      execSync("npm install", { cwd: __dirname, stdio: "ignore" });
      print(green("✓ Done"));
    } catch {
      print(red("✗ Failed — run `npm install` manually."));
    }
  }

  if (needsBuild || needsInstall) {
    process.stdout.write("  Building TypeScript... ");
    try {
      execSync("npm run build", { cwd: __dirname, stdio: "ignore" });
      print(green("✓ Done"));
    } catch {
      print(red("✗ Build failed — run `npm run build` manually and check for errors."));
    }
  }

  // ── Step 7: Output config snippet ───────────────────────────────────────
  const mode = useProfile ? "profile" : "env";
  const { snippet, note } = buildSnippet(mode, url, profileName);

  print();
  print(bold("═══════════════════════════════════════════════════"));
  print(bold("  Setup complete! Add this to your Claude config:"));
  print(bold("═══════════════════════════════════════════════════"));
  print();

  const configPath = claudeDesktopConfigPath();
  print(dim(`Config file: ${configPath}`));
  print();
  print(snippet);
  print();
  if (note) print(dim(`  Note: ${note}`));
  print();
  print(bold("Next steps:"));
  print(`  1. Merge the snippet above into ${dim(path.basename(configPath))}`);
  print("  2. Restart Claude Desktop (quit fully, then reopen)");
  print('  3. Ask Claude: "List the learners in my LRS" to verify');
  print();

  if (useProfile) {
    print(bold("Switching between LRS instances:"));
    print(
      dim(
        `  Change the --profile arg in your config, or add more profiles:\n` +
          `  npm run setup  (run again with a different profile name)`
      )
    );
    print();
  }

  print(dim("For Claude Code (CLI), add the mcpServers block to:"));
  print(dim("  ~/.claude/settings.json  (global)"));
  print(dim("  .claude/settings.json    (project-level)"));
  print();

  if (rl) rl.close();
}

main().catch((err) => {
  print(red(`\nSetup failed: ${err.message}`));
  process.exit(1);
});
