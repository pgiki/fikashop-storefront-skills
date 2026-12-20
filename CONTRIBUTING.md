# Contributing

## Contracts and docs

When fikashop-api storefront behavior changes:

1. Update the source guide: `fikashop-api/docs/storefront-integration.md` (in the fikashop monorepo)
2. Run `scripts/sync-integration-doc.sh` to refresh the vendored copy in this repo
3. Update distilled contracts if the fast path changed:
    - [contracts/INTEGRATION.md](contracts/INTEGRATION.md)
    - [contracts/CATALOG.md](contracts/CATALOG.md)
   - [contracts/PAYMENT-FIELDS.md](contracts/PAYMENT-FIELDS.md)
   - [contracts/DIGITAL-ASSETS.md](contracts/DIGITAL-ASSETS.md)
   - [contracts/ORDERS.md](contracts/ORDERS.md)
   - [contracts/AUTH-SCREENS.md](contracts/AUTH-SCREENS.md)
   - [contracts/OUT-OF-SCOPE.md](contracts/OUT-OF-SCOPE.md)
   - [contracts/CHECKLIST.md](contracts/CHECKLIST.md)
   - [contracts/ERRORS.md](contracts/ERRORS.md)
    - [contracts/PRODUCTION.md](contracts/PRODUCTION.md)
    - [contracts/GLOSSARY.md](contracts/GLOSSARY.md)
    - [contracts/storefront-allowlist.json](contracts/storefront-allowlist.json)
   - [contracts/status-map.json](contracts/status-map.json)
4. Add or update fixtures in [contracts/fixtures/](contracts/fixtures/) — keep `npm test` green
5. Update [SKILL.md](SKILL.md) and [CHANGELOG.md](CHANGELOG.md)
6. With the sibling API checkout available, run `npm run sync:openapi` to refresh the allowlisted OpenAPI snapshot.
7. Run `npm run check:contract-drift`, `npm test`, `npm run typecheck:examples`, `npm run check:links`, and `npm run check:skill`.

## Link policy

Do **not** add markdown links to `fikashop-mobile`, `fikashop-api`, or `fikashop-payments-skills` on GitHub. Use [docs/reference-client-map.md](docs/reference-client-map.md) and inline behaviors instead.

## Agent adapters and skill installation

`SKILL.md` is the single canonical skill; keep its frontmatter within the
portable subset (`npm run check:skill` enforces this). Tool-specific entry
points are thin pointers only — `CLAUDE.md`, `GEMINI.md`, and
`.github/copilot-instructions.md` point at `AGENTS.md`; do not duplicate
API prose into them. Per-tool discovery/install locations live in
[docs/AGENT-SETUP.md](docs/AGENT-SETUP.md) and are implemented by
`scripts/install-agent.mjs`; update both together when a tool moves its
skill directory.

After changing `SKILL.md` or contracts, refresh your local install
(user-level paths shown; swap in `~/.cursor/skills/` for Cursor or
`~/.agents/skills/` for Codex/Gemini CLI/OpenCode):

```bash
node scripts/install-agent.mjs --tool cursor --force   # or codex / claude-code / all
# Manual equivalent (Claude Code, user-level):
ln -sf "$(pwd)" ~/.claude/skills/fikashop-storefront-skills
# Monorepo: from fikashop root (project-level, per agent)
ln -sf "$(pwd)/fikashop-storefront-skills" .claude/skills/fikashop-storefront-skills
ln -sf "$(pwd)/fikashop-storefront-skills" .cursor/skills/fikashop-storefront-skills
ln -sf "$(pwd)/fikashop-storefront-skills" .agents/skills/fikashop-storefront-skills
```

## CI

GitHub Actions (`.github/workflows/ci.yml`) validates fixtures, the pinned storefront OpenAPI contract, TypeScript examples, public-doc link policy, and portable `SKILL.md` frontmatter on push/PR to `main`. For a live source comparison, run `npm run check:contract-drift` with `fikashop-api` checked out beside this repo or set `FIKASHOP_API_DOC` and `FIKASHOP_OPENAPI`.

## Publishing

See [PUBLISHING.md](PUBLISHING.md).
