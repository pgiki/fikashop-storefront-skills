# Loading this pack in your coding agent

This pack is a single Agent Skill (`SKILL.md` at the repository root, with
`name: fikashop-storefront-skills`). Different coding agents discover skills
in different directories, so there is no single install path that works for
every tool. This page is the tool-neutral map; the content of the skill is
identical everywhere.

**Paths checked:** 2026-12-20 against each vendor's documentation. Tool
discovery locations change — re-verify against your tool's current docs if
a path stops working. The skill folder name must match the frontmatter
`name` (`fikashop-storefront-skills`).

## Install with the bundled installer (recommended)

From a clone of this repository (Node.js required, no dependencies):

```bash
# User scope — available in every project on this machine
node scripts/install-agent.mjs --tool codex
node scripts/install-agent.mjs --tool claude-code
node scripts/install-agent.mjs --tool all          # every tool row below

# Project scope — committed to / installed into one storefront repo
node scripts/install-agent.mjs --tool cursor --scope project --target /path/to/storefront

# Preview the plan, or force a copy (default on Windows) over an existing install
node scripts/install-agent.mjs --tool opencode --dry-run
node scripts/install-agent.mjs --tool gemini --mode copy --force
```

The installer links (or copies) the **whole repository**, so the relative
links inside `SKILL.md` keep working. It refuses to install inside the pack
itself and refuses to overwrite an unrelated existing folder unless
`--force` is given. After installing, restart the tool (or start a new
session) and confirm the `fikashop-storefront-skills` skill is listed.

## Per-tool locations

`<pack>` is this repository; `<skills-dir>` is the directory in the
relevant row. Manual equivalent of the installer:
`ln -s <pack> <skills-dir>/fikashop-storefront-skills`.

| Tool | User-level skills dir | Project-level skills dir | Native instruction file |
|------|-----------------------|--------------------------|-------------------------|
| Claude Code | `~/.claude/skills/` | `.claude/skills/` | `CLAUDE.md` (this repo's imports `AGENTS.md`) |
| Codex | `~/.agents/skills/` | `.agents/skills/` | `AGENTS.md` |
| Cursor | `~/.cursor/skills/` (also reads `~/.agents/skills/`) | `.cursor/skills/` (also `.agents/skills/`) | `AGENTS.md`, `.cursor/rules/` |
| GitHub Copilot / VS Code | `~/.copilot/skills/` (also `~/.agents/skills/`) | `.github/skills/` (also `.agents/skills/`) | `.github/copilot-instructions.md`, `AGENTS.md` |
| OpenCode | `~/.config/opencode/skills/` (also `~/.agents/skills/`, `~/.claude/skills/`) | `.opencode/skills/` (also `.agents/skills/`) | `AGENTS.md` |
| Gemini CLI | `~/.gemini/skills/` (or `~/.agents/skills/`) | `.gemini/skills/` (or `.agents/skills/`) | `GEMINI.md` (reads `AGENTS.md` only if configured) |
| Generic / other agents | `~/.agents/skills/` | `.agents/skills/` | `AGENTS.md` |

Notes:

- `~/.agents/skills/` is the widest user-level location: Codex, Cursor,
  Copilot, OpenCode, and Gemini CLI all read it. Claude Code is the
  exception — it needs `~/.claude/skills/` (the installer handles both).
- Some tools read `AGENTS.md` natively at the repository root. When an
  agent session runs **inside a clone of this pack**, the tracked root
  `AGENTS.md` already routes it to `SKILL.md`; `CLAUDE.md`, `GEMINI.md`,
  and `.github/copilot-instructions.md` in this repo are thin pointers to
  it for tools that look for their own filename first.
- Project-scope installs travel with the storefront repository (including
  in cloud/remote agent sessions, which may not sync user-level skills).
  Prefer project scope for team or hosted/CI agent runs, user scope for
  personal setups.

## No-install alternative

If you cannot install skills in your tool, clone this pack next to your
storefront project and point the agent at it. In your project's
`AGENTS.md` (or your tool's equivalent instruction file), add:

```markdown
## FikaShop storefront integration

When building or changing a FikaShop storefront in this repo, first read
`<path-to-clone>/fikashop-storefront-skills/SKILL.md` and follow it;
use `<path-to-clone>/fikashop-storefront-skills/contracts/INTEGRATION.md`
as the fast path and the pack's fixtures/examples for payload shapes.
Never invent partner IDs, API hosts, or credentials — ask me for them.
```

Non-skill-aware tools (plain chat, RAG/indexing) can start from
[`llms.txt`](../llms.txt), which indexes the guide, contracts, and examples.
