# Changelog

## Unreleased

### Fixed — contract audit vs fikashop-api

- Documented the product-list category scope filter `?categories__id__in=1,2,3` (selected categories plus descendants, scoped server-side; invalid/empty lists return an empty page) in [CATALOG.md](contracts/CATALOG.md).
- Aligned checkout required-field guidance with the API: `shipping_method_code`/`shipping_address` are optional for non-shipping baskets (default `no-shipping-required`, partial addresses ignored) and required for shipping baskets unless `user_address` applies — updated [INTEGRATION.md](contracts/INTEGRATION.md) §5 and [HOSTED-CHECKOUT.md](contracts/HOSTED-CHECKOUT.md).

### Changed — agent- and stack-neutral skill

- The skill is no longer framed as Cursor-only: `SKILL.md`, README, PUBLISHING, and CONTRIBUTING now describe the open Agent Skills format with install instructions for Claude Code, Cursor, Codex, Gemini CLI, OpenCode, and other compatible agents (user- and project-level skills directories).
- Stack-neutral framing: the HTTP/JSON contract is canonical; TypeScript and curl examples are labelled as reference implementations that can be re-implemented in any language/framework.

### Added — agent-agnostic loading

- Tool-neutral skill packaging: tracked root `AGENTS.md` (canonical pointer, authority order, stop rule, secret-handling hard rules) with thin `CLAUDE.md`, `GEMINI.md`, and `.github/copilot-instructions.md` pointers; `docs/AGENT-SETUP.md` maps each tool's skill directories (checked 2026-12-20) and documents the no-install alternative; `llms.txt` indexes the pack for non-skill-aware agents.
- Added `scripts/install-agent.mjs`: cross-platform installer (`--tool claude-code|codex|cursor|copilot|opencode|gemini|agents|all`, `--scope user|project`, `--mode link|copy`, `--dry-run`, `--force`) replacing Unix-only Cursor symlink instructions in README/`PUBLISHING.md`/`CONTRIBUTING.md`.
- Added `scripts/check-skill.mjs` (`npm run check:skill`, CI step) validating portable `SKILL.md` frontmatter: spec-shaped `name` matching the installed folder, `description` stating when to use and when not to use the skill, and no tool-specific fields in the canonical file.
- `SKILL.md` gained an explicit authority order (deployment values/live API > live OpenAPI > pinned subset/contracts > canonical guide > examples/fixtures) and a stop rule against invented endpoints/credentials.

### Added — hosted checkout

- Added [contracts/HOSTED-CHECKOUT.md](contracts/HOSTED-CHECKOUT.md): optional partner-server hosted checkout flow — basket preparation with the shopper's `Session-Id`, `POST /shop/api/checkout/sessions/` with `X-Partner-Checkout-Key`, redirect to `session.url` (`?token=…`), capability-scoped hosted-page endpoints (`X-Hosted-Checkout-Token`), return URL placeholder/appended-param outcomes, server-side verification (`payment_status: "paid"`), expiry, and signed `checkout.session.*` webhooks.
- Added hosted fixtures (`hosted-session-create-request`, `hosted-session`, `hosted-session-resolve`, `hosted-checkout-submit-request`, `hosted-payment-status`, `hosted-webhook-async-payment-succeeded`), [docs/examples/hosted-checkout.ts](docs/examples/hosted-checkout.ts), and curl scripts `hosted-checkout-create.sh` / `hosted-checkout-verify.sh`.
- Updated SKILL.md, README, INTEGRATION.md (§6b), ENDPOINTS.md, AUTH-SCREENS.md, ERRORS.md, PRODUCTION.md, CHECKLIST.md, GLOSSARY.md, OUT-OF-SCOPE.md, reference-client-map.md, status-map.json, and fixture tests for hosted checkout.
- Hosted capability links use the `?token=` query parameter (not a URL fragment) and are copyable/shareable secrets; hosted browser responses omit `url`, `client_reference_id`, and `metadata`.
- Added checkout key issuance and management guidance: partner staff can create/list/rotate/revoke `X-Partner-Checkout-Key` in FikaShop Admin (Settings → Security → API keys) or FikaShop Mobile (Settings → Developer → API keys for staff/superuser accounts), with the raw key shown once and allowed HTTPS return origins set at creation/rotation. Documented the staff management endpoints, operator CLI fallback, and refreshed hosted-checkout examples, checklists, troubleshooting, auth screens, endpoints, production notes and OpenAPI storefront allowlist/snapshot.

### Synced 2026-12-15

- Synced the canonical integration guide to the current API source and corrected payment-state routing, guest-order token use, `start-session` response shape, fulfilment fields, currency discovery and checkout idempotency guidance.
- Added the partner-scoped promo-code removal route to the API and storefront contract.
- Added the OpenAPI storefront allowlist/snapshot, documentation drift checks and header contract checks.
- Updated third-party onboarding, glossary, endpoint reference, checkout/payment examples and fixtures; removed operator-only basket runbook/ADR copies and unrelated hosting notification details.
- Corrected the generated API OpenAPI auth/header documentation and Postman export; added `make openapi-check`.
- Following an external-integrator review pass:
  - Catalogue scoping clarified everywhere: `X-Partner-Id` alone does not filter `/products/` or `/ranges/` — `?partner={PARTNER_ID}` is required (guide, contracts, examples, curl).
  - Store home corrected to two calls: partner detail (`is_open`, `min_order_amount`, opening hours, `storefront.allow_anonymous_checkout`) + categories-only menu endpoint; added `partner-detail.json` / `partner-categories.json` fixtures.
  - Removed maintainer-only local-dev/demo-partner values (`127.0.0.1:8076`, `X-Partner-Id: 1`) from the pack and guide request examples.
  - `start-session` without login unified to `401` (was documented as `405` in two places).
  - OpenAPI fixes in the API: order `lines`/`payments`/`payment_sources` now typed from their serializers (were `object`/`Nested`), order `exchange_rate` serialized as a string like every other display serializer, nullable `image_url`/`guest_access_token`, removed stray `pk` path parameter on payment-states, and empty request bodies on order claim/cancel. Pinned subset regenerated.
  - Full claim/cancel contracts added (guide §11.7/§11.8, ORDERS.md): no body, token rules, 403/404/409 semantics, idempotency.
  - Cash/COD clarified: deferred cash creates no payment row — checkout returns `payments: []`, go straight to confirmation.
  - Currencies: removed static list (and `GBP`); derive from `payment-methods/currencies/` / `supported_currencies` (now in the payment-methods fixture).
  - Money wire types: fixtures and guide examples corrected to JSON numbers (`exchange_rate` remains a string; payment-state `amount` remains a coerced string); fixture tests assert these shapes.
  - Voucher `406` body corrected to `non_field_errors` (+ fixture); `user_address` documented as a bare integer id.
  - Link/anchor checker (`scripts/check-links.mjs`) added and wired into `check:links`/CI; fixed broken anchors and the dead changelog link.
  - Curl examples: hostname extracted without port, `--fail-with-body` so error bodies are visible, optional Bearer on COD checkout, URL-encoded voucher codes, token-only polling without a session.
  - Checkable go-live probes documented: CORS preflight, reCAPTCHA `406` shape/retry, guest-checkout flag source, session-realm `403` recovery, shipping quote `expires_at` (epoch seconds).
- Second external-integrator review pass:
  - OpenAPI `display_*` money fields retyped from `string` to `number` (generated getter annotation in `display_getter`); `payments[].status` now required in the schema; claim/cancel operations document `401`/`403`/`404`/`409` `{"detail": ...}` error bodies.
  - Fixed a doubled `?partner=` in the shipping quote example, a trailing comma in the guide's cash example, `{pk}` placeholders in the digital-assets contract, and “both integers” wording for `{id-or-number}` (`number` is a string).
  - `partner-detail.json` fixture de-collided to a fictional store id; shipping fixture expiry moved to 2100 so its test cannot time-bomb.
  - OIDC PKCE example now persists and verifies `state` (and handles `error`) before code exchange; `add-voucher.sh` builds its JSON body with Python instead of shell interpolation.
- Third review pass: removed the remaining “header alone is sufficient” catalogue claims and unscoped `/products/` examples from the guide (bootstrap/currency/checklist snippets now include `?partner=`), de-duplicated SKILL.md pitfalls, aligned §5 `?partner=` steps, replaced `{pk}` with `{id-or-slug}`/`{id-or-number}` in Appendix C, and made `add-to-cart.sh` build its JSON body safely for numeric/slug/UPC product ids.

### Earlier unreleased entries

### Added

- Public **product groups (ranges)** for storefront browse: `GET /shop/api/ranges/`, `GET /shop/api/ranges/{id}/`, and `GET /shop/api/products/?range=` — documented in [CATALOG.md](contracts/CATALOG.md#product-groups-ranges), [ENDPOINTS.md](contracts/ENDPOINTS.md), [INTEGRATION.md §2](contracts/INTEGRATION.md#2-catalog), synced [storefront-integration.md §4.4](docs/storefront-integration.md#44-product-groups-ranges), and [list-ranges.sh](docs/examples/curl/list-ranges.sh). Staff management remains `/shop/api/admin/ranges/` ([OUT-OF-SCOPE.md](contracts/OUT-OF-SCOPE.md)).
- **Promo codes in scope:** `POST /shop/api/basket/add-voucher/` documented in [INTEGRATION.md](contracts/INTEGRATION.md#voucher-promo-code), [ERRORS.md](contracts/ERRORS.md), [storefront-integration.md §6.5](docs/storefront-integration.md#65-add-voucher-promo-code), and [add-voucher.sh](docs/examples/curl/add-voucher.sh). Removed from out-of-scope (staff create/manage vouchers remains out of scope).

### Changed

- **Breaking (docs):** Removed links to private monorepo repos (`fikashop-mobile`, `fikashop-api`, `fikashop-payments-skills`). Integration is now self-contained via [docs/reference-client-map.md](docs/reference-client-map.md), examples, and contracts.
- Sync script no longer injects `github.com/fikachu/fikashop` URLs when vendoring the integration guide.
- Postman collection references replaced with `{API_BASE}/docs/` OpenAPI.

### Added (prior)

- Expanded [docs/reference-client-map.md](docs/reference-client-map.md): customer journey, client module behaviors, example links.
- `npm run check:links` CI guard against private repo URLs.

### Added (prior)

- Self-contained publish package: vendored `docs/storefront-integration.md`, contracts, fixtures, CI
- Contracts: `CATALOG`, `PAYMENT-FIELDS`, `DIGITAL-ASSETS`, `OUT-OF-SCOPE`, `CHECKLIST`, `AUTH-SCREENS`, `ORDERS`
- Onboarding: `GETTING-STARTED.md`, `TROUBLESHOOTING.md`, `reference-client-map.md`
- Examples: TypeScript flows, OIDC PKCE doc, curl scripts, wallet/guest/digital helpers
- Sync script: `scripts/sync-integration-doc.sh`
- `contracts/status-map.json` for order/payment status normalization
