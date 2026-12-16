# Out of scope

This skill covers the **customer shopping journey** for one store: catalog, cart, shipping, checkout, payment, orders and digital downloads. It does not require the reader to manage the store or know Fikashop internals.

| Topic | Notes |
| ----- | ----- |
| Store onboarding and admin APIs | The organization providing your integration supplies the API host and `{PARTNER_ID}`. `/shop/api/admin/` is for authorized staff, not customer storefronts. |
| Product group **management** | Create/edit ranges, pin products, images: `/shop/api/admin/ranges/` (staff). Customer browse of public groups is in scope — [CATALOG.md](CATALOG.md) |
| Voucher / offer **management** | Create codes and offers: `/shop/api/admin/vouchers/`, `/shop/api/admin/offers/` (staff). Applying a code at checkout is in scope — [INTEGRATION.md §3](INTEGRATION.md#voucher-promo-code) |
| Marketplace partner discovery | Optional `GET /partners/` — not required for branded single-store sites ([CATALOG.md](CATALOG.md)) |
| Marketplace store discovery | Not needed for a branded single-store storefront; your integration provider supplies the store identifier. |
| Staff management | Product, collection, voucher and order administration uses staff-only routes. |
| Wallet top-up and subscription management | Separate APIs and payment flows; not part of standard shop checkout. |
| Service-specific products | Domains, email/VPS provisioning, appointments and standalone invoices have separate setup and lifecycle APIs. This skill only covers the standard product purchase flow. |
| Deferred cash completion | Staff-only operation; storefronts show the order confirmation and later refresh order status. |
| Payment provider webhooks | Server-to-server callbacks. Storefronts read order/payment status from the API; do not implement a public webhook receiver in the client. |

## In scope

Catalog → cart (incl. promo codes) → shipping → checkout → payment capture → orders → digital downloads.
