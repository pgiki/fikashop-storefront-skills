# Publishing

This repository is an **Agent Skill** (open Agent Skills format: a folder containing `SKILL.md`, tool-neutral) and integrator documentation pack, compatible with Claude Code, Cursor, Codex, Gemini CLI, OpenCode, and other Agent Skills-compatible agents. It does not ship an npm or PyPI package.

## Clone and install

Clone the repository, then link (or copy) the folder into your agent's skills directory — `~/.claude/skills/` (Claude Code), `~/.cursor/skills/` (Cursor), or `~/.agents/skills/` (Codex, Gemini CLI, OpenCode, …); use the project-level equivalents (`.claude/skills/`, `.cursor/skills/`, `.agents/skills/`) to scope it to one project:

```bash
git clone <storefront-skills-repo-url> fikashop-storefront-skills
cd fikashop-storefront-skills
ln -sf "$(pwd)" ~/.claude/skills/fikashop-storefront-skills   # example: Claude Code user-level
node scripts/install-agent.mjs --tool all --dry-run   # preview each tool's skill directory
node scripts/install-agent.mjs --tool cursor          # install for Cursor (or codex, claude-code, copilot, opencode, gemini)
```

Per-tool locations, user vs project scope, and the no-install alternative are in [docs/AGENT-SETUP.md](docs/AGENT-SETUP.md). Then invoke the `fikashop-storefront-skills` skill in your agent (e.g. Claude Code `/fikashop-storefront-skills`, Cursor `@fikashop-storefront-skills`, or reference `SKILL.md` directly); other tools route to the skill by name/description once installed.

## Relationship to fikashop-api

| Artifact | Location |
| -------- | -------- |
| Source integration guide | `fikashop-api/docs/storefront-integration.md` (private monorepo) |
| Vendored copy (this repo) | [docs/storefront-integration.md](docs/storefront-integration.md) |
| Screen-to-API map | [docs/reference-client-map.md](docs/reference-client-map.md) |
| Sync script | [scripts/sync-integration-doc.sh](scripts/sync-integration-doc.sh) |
| Storefront endpoint allowlist | [contracts/storefront-allowlist.json](contracts/storefront-allowlist.json) |
| OpenAPI snapshot | [contracts/openapi-storefront.yaml](contracts/openapi-storefront.yaml) |

When the API guide or routes change, sync the guide, update the distilled contracts, then run `npm run sync:openapi` and `npm run check:contract-drift`. The sync marker records the API source revision; `check-guide-sync.sh` compares the vendored guide against the source when both repos are available.

## Self-contained documentation policy

This skill pack must not link to private monorepo repos (`fikashop-mobile`, `fikashop-api`, `fikashop-payments-skills`). Integrators get everything they need from:

- [docs/storefront-integration.md](docs/storefront-integration.md)
- [docs/reference-client-map.md](docs/reference-client-map.md)
- [contracts/](contracts/) and [docs/examples/](docs/examples/)
- Live API OpenAPI at `{API_BASE}/docs/`

Run `npm run check:contract-drift`, `npm test`, `npm run typecheck:examples`, `npm run check:links`, and `npm run check:skill` before publishing.

## GitHub release checklist

- [ ] `docs/storefront-integration.md` synced from fikashop-api
- [ ] OpenAPI snapshot matches allowlist and docs
- [ ] `npm test`, typecheck, contract drift, link and skill-frontmatter checks pass
- [ ] [SKILL.md](SKILL.md) and [contracts/CHECKLIST.md](contracts/CHECKLIST.md) reflect current API
- [ ] No links to private monorepo GitHub URLs
