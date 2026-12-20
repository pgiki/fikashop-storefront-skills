# fikashop-storefront-skills

Agent Skill for integrating **custom storefronts** (web or mobile) with **fikashop-api**: catalog, `Session-Id` basket, shipping, checkout (including optional FikaShop-hosted checkout), payment capture, orders, and digital downloads. The skill uses the open Agent Skills format (`SKILL.md` with `name`/`description` frontmatter), so it works in any compatible coding agent — Claude Code, Cursor, Codex, Copilot, Gemini CLI, OpenCode, and others. The contract is plain HTTP + JSON and can be implemented in any language or framework; the TypeScript/curl examples are reference implementations, not requirements.

**Single-partner scope:** use the store ID or code supplied for your integration. FikaChu provisions the store and provides the API host, partner identifier, and (if sign-in is needed) OIDC client details.

| Path | What |
|------|------|
| [SKILL.md](SKILL.md) | Coding-agent skill (Agent Skills format) — invoke as `fikashop-storefront-skills`; tool-specific loading in [docs/AGENT-SETUP.md](docs/AGENT-SETUP.md) |
| [AGENTS.md](AGENTS.md) | Always-loaded agent instructions pointer (canonical; `CLAUDE.md`/`GEMINI.md`/`.github/copilot-instructions.md` point here) |
| [llms.txt](llms.txt) | Plain index for non-skill-aware agents/RAG |
| [docs/storefront-integration.md](docs/storefront-integration.md) | Full integrator guide (canonical, self-contained) |
| [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) | Prerequisites and first API call |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common integration failures |
| [contracts/INTEGRATION.md](contracts/INTEGRATION.md) | Agent fast path (bootstrap → orders) |
| [contracts/CATALOG.md](contracts/CATALOG.md) | Catalog query params, modifiers |
| [contracts/PAYMENT-FIELDS.md](contracts/PAYMENT-FIELDS.md) | Checkout/capture `input_fields` |
| [contracts/DIGITAL-ASSETS.md](contracts/DIGITAL-ASSETS.md) | Digital downloads |
| [contracts/ORDERS.md](contracts/ORDERS.md) | Order history, receipt, resume payment |
| [contracts/HOSTED-CHECKOUT.md](contracts/HOSTED-CHECKOUT.md) | Optional partner-server hosted checkout flow, capability endpoints, webhooks |
| [contracts/AUTH-SCREENS.md](contracts/AUTH-SCREENS.md) | Headers per screen |
| [contracts/GLOSSARY.md](contracts/GLOSSARY.md) | API terms in plain language |
| [contracts/ENDPOINTS.md](contracts/ENDPOINTS.md) | Single-store customer endpoint quick reference |
| [contracts/openapi-storefront.yaml](contracts/openapi-storefront.yaml) | Pinned OpenAPI subset checked against the endpoint allowlist |
| [contracts/](contracts/) | Endpoints, errors, production, checklist |
| [contracts/fixtures/](contracts/fixtures/) | Example JSON payloads |
| [docs/examples/](docs/examples/) | TypeScript and curl patterns |
| [CHANGELOG.md](CHANGELOG.md) | Contract and doc changes |

## Install for your coding agent

This pack follows the open Agent Skills format: a folder containing `SKILL.md`. Clone the repository URL you were given, then install it with the bundled cross-platform installer (Node.js, no dependencies). It links or copies the whole pack into your tool's skill directory, for you personally or for one project:

| Agent | User-level skills dir | Project-level skills dir |
|-------|-----------------------|--------------------------|
| Claude Code | `~/.claude/skills/` | `.claude/skills/` |
| Cursor | `~/.cursor/skills/` | `.cursor/skills/` |
| Codex, Gemini CLI, OpenCode, other Agent Skills-compatible agents | `~/.agents/skills/` | `.agents/skills/` |

```bash
git clone <storefront-skills-repo-url> fikashop-storefront-skills
cd fikashop-storefront-skills
node scripts/install-agent.mjs --tool claude-code            # user scope: ~/.claude/skills/
node scripts/install-agent.mjs --tool codex                 # user scope: ~/.agents/skills/
node scripts/install-agent.mjs --tool cursor --scope project --target /path/to/your-storefront
node scripts/install-agent.mjs --tool all --dry-run         # preview every tool's location
# Manual alternative (Claude Code, user-level — swap in your agent's directory from the table):
ln -sf "$(pwd)" ~/.claude/skills/fikashop-storefront-skills
```

Per-tool directories (Cursor, Copilot, OpenCode, Gemini CLI, generic
`~/.agents/skills/`), project vs user scope, and a no-install
"clone and point your agent at it" alternative are documented in
[docs/AGENT-SETUP.md](docs/AGENT-SETUP.md). Then reference the skill by name
in your tool (for example `@fikashop-storefront-skills` in Cursor) or just
start a task — agents route to it by its description.

Then invoke the `fikashop-storefront-skills` skill in your agent (e.g. Claude Code `/fikashop-storefront-skills`, Cursor `@fikashop-storefront-skills`).

## For humans vs agents

| Audience | Start here |
|----------|------------|
| Developers | [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) → [contracts/INTEGRATION.md](contracts/INTEGRATION.md) |
| Coding agents (Claude Code, Cursor, Codex, Gemini CLI, OpenCode, …) | [AGENTS.md](AGENTS.md) → [SKILL.md](SKILL.md) → [contracts/INTEGRATION.md](contracts/INTEGRATION.md) (per-tool loading: [docs/AGENT-SETUP.md](docs/AGENT-SETUP.md)) |

## Prerequisites

- `{PARTNER_ID}` (numeric ID or store `code`) from the organization providing your integration details
- `{API_BASE}` (default reference host: `https://api.fikashop.app`; use your assigned host if different)
- OIDC public client at `https://oidc.fikachu.com` with PKCE redirect URI
- For optional hosted checkout: a server-side `X-Partner-Checkout-Key` (`sk_fika_{test|live}_…`) created by partner staff in **FikaShop Admin → Settings → Security → API keys** or **FikaShop Mobile → Settings → Developer → API keys** (shown once), or issued by the FikaShop operator

The public API does not provide self-service storefront/partner onboarding. Ask the person or organisation operating your store for these values before building the integration.

## Quick start

1. Configure the API host and store identifier supplied for your integration; configure OIDC only if your storefront needs customer sign-in.
2. Create/persist `Session-Id: SID:ANON:{hostname}:{uuid}`.
3. `GET /shop/api/partners/{PARTNER_ID}/` → store profile + gating fields, and `GET …/categories/` → menu (categories only).
4. `POST /shop/api/basket/add-product/` → cart.
5. `POST /shop/api/basket/shipping-methods/` with address + `location`.
6. If sign-in is required, complete OIDC and call `GET /shop/api/start-session/` with the same UUID.
7. Load available payment methods, then `POST /shop/api/checkout/` with a stable `Idempotency-Key`.
8. If `order.payments.length > 0` → `POST /payments/process/{reference}/`; otherwise show confirmation. Keep `guest_access_token` for guest-order access.

**Hosted checkout alternative:** obtain a server-side `X-Partner-Checkout-Key` from FikaShop Admin/Mobile → API keys (allowed HTTPS return origins are configured with the key; the raw value is shown once) or from the FikaShop operator, create a session from your server with `POST /shop/api/checkout/sessions/` (`X-Partner-Checkout-Key` + the shopper's `Session-Id`), redirect the browser to `session.url`, then verify the session server-side (`payment_status: "paid"`) and/or handle signed `checkout.session.*` webhooks before fulfillment. Rotate/revoke the key from the same screen. See [contracts/HOSTED-CHECKOUT.md](contracts/HOSTED-CHECKOUT.md).

See [contracts/CHECKLIST.md](contracts/CHECKLIST.md) for the full QA list.

This skill pack is **self-contained**: guides, contracts, fixtures, and examples live in this repo. Use `{API_BASE}/docs/` for the deployment's live OpenAPI schema. The examples are integration patterns; replace sample partner IDs and addresses with values supplied for your store.

MIT — [LICENSE](LICENSE)
