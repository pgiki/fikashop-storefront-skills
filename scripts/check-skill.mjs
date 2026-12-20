#!/usr/bin/env node
// Validate the portable Agent Skills frontmatter of SKILL.md.
//
// The skill is consumed by several coding agents, so the canonical file must
// stay within the interoperable subset: `name` + `description` (plus optional
// spec fields) with no tool-specific keys. See docs/AGENT-SETUP.md.
//
// Usage: node scripts/check-skill.mjs [path-to-SKILL.md]

import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const EXPECTED_SKILL_NAME = "fikashop-storefront-skills";

// Optional fields defined by the Agent Skills specification. Anything else is
// a tool-specific extension and belongs in that tool's adapter file, not here.
const ALLOWED_FIELDS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Minimal YAML-subset parser for top-level frontmatter scalars.
 * Handles plain values, single/double-quoted values, and folded (`>-`/`>`)
 * or block (`|-`/`|`) scalars. Nested/indented content under a key with an
 * empty value is collected as a single space-joined string.
 */
export function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") {
    throw new Error("SKILL.md must start with a `---` frontmatter delimiter");
  }
  const end = lines.findIndex((line, i) => i > 0 && line.trim() === "---");
  if (end === -1) {
    throw new Error("SKILL.md frontmatter is missing its closing `---` delimiter");
  }

  const data = {};
  let i = 1;
  while (i < end) {
    const match = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(lines[i]);
    if (!match) {
      i += 1;
      continue;
    }
    const [, key, rawValue] = match;
    const value = rawValue.trim();
    if (value === ">" || value === ">-" || value === "|" || value === "|-") {
      const folded = value.startsWith(">");
      const parts = [];
      i += 1;
      while (i < end && (/^[ \t]/.test(lines[i]) || lines[i].trim() === "")) {
        if (lines[i].trim() !== "") parts.push(lines[i].trim());
        i += 1;
      }
      data[key] = parts.join(folded ? " " : "\n");
      continue;
    }
    if (value === "") {
      const parts = [];
      i += 1;
      while (i < end && /^[ \t]/.test(lines[i])) {
        parts.push(lines[i].trim());
        i += 1;
      }
      data[key] = parts.join(" ");
      continue;
    }
    data[key] =
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
        ? value.slice(1, -1)
        : value;
    i += 1;
  }

  return { data, body: lines.slice(end + 1).join("\n") };
}

export function validateSkill(text, { expectedName = EXPECTED_SKILL_NAME } = {}) {
  const errors = [];
  let parsed;
  try {
    parsed = parseFrontmatter(text);
  } catch (err) {
    return [`frontmatter: ${err.message}`];
  }
  const { data, body } = parsed;

  for (const key of Object.keys(data)) {
    if (!ALLOWED_FIELDS.has(key)) {
      errors.push(
        `frontmatter: unsupported field "${key}" (allowed: ${[...ALLOWED_FIELDS].join(", ")}); ` +
          "tool-specific fields belong in that tool's adapter, not SKILL.md",
      );
    }
  }

  const name = data.name ?? "";
  if (!name) {
    errors.push("frontmatter: `name` is required");
  } else {
    if (name.length > 64 || !NAME_PATTERN.test(name)) {
      errors.push(
        "frontmatter: `name` must be 1-64 lowercase letters, digits, or single hyphens",
      );
    }
    if (expectedName && name !== expectedName) {
      errors.push(
        `frontmatter: \`name\` must be "${expectedName}" (it must match the installed skill folder name), got "${name}"`,
      );
    }
  }

  const description = data.description ?? "";
  if (!description) {
    errors.push("frontmatter: `description` is required");
  } else {
    if (description.length > 1024) {
      errors.push(
        `frontmatter: \`description\` is ${description.length} chars (max 1024)`,
      );
    }
    if (!description.includes("Use when")) {
      errors.push(
        'frontmatter: `description` must say when to use the skill ("Use when …") so agents can route to it',
      );
    }
    if (!description.includes("Do not use")) {
      errors.push(
        'frontmatter: `description` must include a negative scope ("Do not use …") so agents do not mis-trigger it',
      );
    }
  }

  if (!body.trim()) {
    errors.push("body: SKILL.md instructions body must not be empty");
  }

  return errors;
}

function main() {
  const file = path.resolve(process.argv[2] ?? "SKILL.md");
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    console.error(`check-skill: cannot read ${file}: ${err.message}`);
    process.exit(1);
  }
  const errors = validateSkill(text);
  if (errors.length) {
    console.error(`check-skill: ${errors.length} problem(s) in ${file}:`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log(`SKILL.md frontmatter OK (${file}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
