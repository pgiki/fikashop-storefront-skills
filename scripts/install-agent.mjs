#!/usr/bin/env node
// Install this skill pack into a coding agent's skill directory.
//
// The whole repository is the skill folder (SKILL.md at its root, relative
// links into contracts/ and docs/), so installing means linking or copying
// this repo to <skills-dir>/fikashop-storefront-skills. This script knows
// each tool's documented directory for both user and project scope; see
// docs/AGENT-SETUP.md for the rationale and the no-install alternative.
//
// Usage:
//   node scripts/install-agent.mjs --tool codex [--scope user|project]
//                                  [--target <dir>] [--mode link|copy]
//                                  [--force] [--dry-run]
//   node scripts/install-agent.mjs --tool all --scope project --target <storefront-repo>

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const TOOLS = {
  "claude-code": {
    label: "Claude Code",
    userDir: () => path.join(homedir(), ".claude", "skills"),
    projectDir: (target) => path.join(target, ".claude", "skills"),
  },
  codex: {
    label: "Codex",
    userDir: () => path.join(homedir(), ".agents", "skills"),
    projectDir: (target) => path.join(target, ".agents", "skills"),
  },
  cursor: {
    label: "Cursor",
    userDir: () => path.join(homedir(), ".cursor", "skills"),
    projectDir: (target) => path.join(target, ".cursor", "skills"),
  },
  copilot: {
    label: "GitHub Copilot / VS Code",
    userDir: () => path.join(homedir(), ".copilot", "skills"),
    projectDir: (target) => path.join(target, ".github", "skills"),
  },
  opencode: {
    label: "OpenCode",
    userDir: () => path.join(homedir(), ".config", "opencode", "skills"),
    projectDir: (target) => path.join(target, ".opencode", "skills"),
  },
  gemini: {
    label: "Gemini CLI",
    userDir: () => path.join(homedir(), ".gemini", "skills"),
    projectDir: (target) => path.join(target, ".gemini", "skills"),
  },
  agents: {
    label: "Generic ~/.agents/skills (read by many tools)",
    userDir: () => path.join(homedir(), ".agents", "skills"),
    projectDir: (target) => path.join(target, ".agents", "skills"),
  },
};

export const USAGE = `Usage:
  node scripts/install-agent.mjs --tool <${Object.keys(TOOLS).join("|")}|all>
      [--scope user|project] [--target <dir>] [--mode link|copy]
      [--source <skill-pack-dir>] [--force] [--dry-run]

  --scope   user (default): install into ${"$HOME"} for all projects
            project: install into <target> (default: current directory)
  --mode    link (default; copy on Windows) or copy the pack
  --force   replace an existing install at the destination
  --dry-run print the plan without changing anything`;

export function parseSkillName(skillFileText) {
  const match = /^---[\s\S]*?^name:[ \t]*([^\n\r]+)/m.exec(skillFileText);
  if (!match) return null;
  const name = match[1].trim().replace(/^["']|["']$/g, "");
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ? name : null;
}

export function parseArgs(argv) {
  const opts = {
    tool: null,
    scope: "user",
    target: null,
    mode: null,
    source: null,
    force: false,
    dryRun: false,
  };
  const valueFlags = new Set(["--tool", "--scope", "--target", "--mode", "--source"]);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--force") {
      opts.force = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (valueFlags.has(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${arg} requires a value\n\n${USAGE}`);
      }
      i += 1;
      opts[arg.slice(2)] = value;
    } else {
      throw new Error(`Unknown argument: ${arg}\n\n${USAGE}`);
    }
  }
  if (!opts.tool) throw new Error(`--tool is required\n\n${USAGE}`);
  if (opts.tool !== "all" && !(opts.tool in TOOLS)) {
    throw new Error(
      `Unknown --tool "${opts.tool}" (expected ${Object.keys(TOOLS).join(", ")} or all)`,
    );
  }
  if (!["user", "project"].includes(opts.scope)) {
    throw new Error(`--scope must be "user" or "project", got "${opts.scope}"`);
  }
  if (opts.mode !== null && !["link", "copy"].includes(opts.mode)) {
    throw new Error(`--mode must be "link" or "copy", got "${opts.mode}"`);
  }
  if (opts.mode === null) {
    // Symlinks need privileges on Windows; a copy always works.
    opts.mode = process.platform === "win32" ? "copy" : "link";
    opts.modeDefaulted = true;
  }
  return opts;
}

function isInsideOrEqual(candidate, dir) {
  const rel = path.relative(dir, candidate);
  return rel === "" || !(rel.startsWith("..") && (rel === ".." || rel.startsWith(`..${path.sep}`)));
}

export function defaultSourceDir() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
}

export function planInstalls(opts, sourceDir) {
  const source = path.resolve(sourceDir);
  const skillFile = path.join(source, "SKILL.md");
  if (!existsSync(skillFile)) {
    throw new Error(`No SKILL.md found in ${source} — pass --source <skill-pack-dir>`);
  }
  const skillName = parseSkillName(readFileSync(skillFile, "utf8"));
  if (!skillName) {
    throw new Error(`Could not read a valid skill "name" from ${skillFile}`);
  }

  const target = path.resolve(opts.target ?? process.cwd());
  const toolKeys = opts.tool === "all" ? Object.keys(TOOLS) : [opts.tool];
  const entries = [];

  for (const toolKey of toolKeys) {
    const tool = TOOLS[toolKey];
    const baseDir =
      opts.scope === "user" ? tool.userDir() : tool.projectDir(target);
    const dest = path.join(baseDir, skillName);

    if (isInsideOrEqual(dest, source)) {
      throw new Error(
        `Refusing to install into the skill pack itself (${dest} is inside ${source}).\n` +
          "For a project install, pass --target <your-storefront-repo>.",
      );
    }

    let action = opts.mode;
    let existing = null;
    try {
      const stat = lstatSync(dest);
      existing = stat;
      if (stat.isSymbolicLink() && realpathSync(dest) === realpathSync(source)) {
        action = "already-installed";
      } else if (!opts.force) {
        throw new Error(
          `${dest} already exists and is not this pack.\nRe-run with --force to replace it, or remove it first.`,
        );
      } else {
        action = "replace";
      }
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }

    entries.push({ toolKey, label: tool.label, dest, source, mode: opts.mode, action, existing });
  }
  return { skillName, entries };
}

function removeExisting(entry) {
  if (!entry.existing) return;
  if (entry.existing.isSymbolicLink()) {
    unlinkSync(entry.dest);
  } else {
    rmSync(entry.dest, { recursive: true, force: true });
  }
}

function copyPack(source, dest) {
  cpSync(source, dest, {
    recursive: true,
    filter: (src) => {
      const base = path.basename(src);
      return base !== ".git" && base !== "node_modules";
    },
  });
}

export function applyPlan(plan, { dryRun } = {}) {
  const lines = [];
  for (const entry of plan.entries) {
    if (entry.action === "already-installed") {
      lines.push(`already installed: ${entry.dest} (${entry.label})`);
      continue;
    }
    if (dryRun) {
      lines.push(
        `[dry-run] would ${entry.action === "replace" ? "replace with " : ""}${entry.mode} ${entry.source} -> ${entry.dest} (${entry.label})`,
      );
      continue;
    }
    mkdirSync(path.dirname(entry.dest), { recursive: true });
    if (entry.action === "replace") removeExisting(entry);
    if (entry.mode === "link") {
      symlinkSync(entry.source, entry.dest, process.platform === "win32" ? "junction" : "dir");
    } else {
      copyPack(entry.source, entry.dest);
    }
    lines.push(
      `${entry.action === "replace" ? "replaced" : "installed"} (${entry.mode}): ${entry.dest} (${entry.label})`,
    );
  }
  return lines;
}

function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    console.error(`install-agent: ${err.message}`);
    process.exit(1);
  }
  const sourceDir = opts.source ? path.resolve(opts.source) : defaultSourceDir();
  let plan;
  try {
    plan = planInstalls(opts, sourceDir);
  } catch (err) {
    console.error(`install-agent: ${err.message}`);
    process.exit(1);
  }
  if (opts.modeDefaulted && process.platform === "win32") {
    console.log("install-agent: Windows detected — defaulting to --mode copy (pass --mode link to force a junction).");
  }
  for (const line of applyPlan(plan, { dryRun: opts.dryRun })) {
    console.log(line);
  }
  if (!opts.dryRun) {
    console.log(
      `\nNext: restart your coding agent (or start a new session) and check that the ` +
        `"${plan.skillName}" skill is listed; invoke it by name when building your storefront.`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
