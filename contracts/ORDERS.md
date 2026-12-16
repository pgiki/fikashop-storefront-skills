# Orders contract

Order history, detail, receipts, and resuming payment. Full guide: [docs/storefront-integration.md §11](../docs/storefront-integration.md#11-order-management).

## List orders

```http
GET /shop/api/orders/?page=1
X-Partner-Id: {PARTNER_ID}
Authorization: Bearer {ACCESS_TOKEN}
```

Paginated: `{ page, count, results: [{ id, number, status, total_incl_tax, … }] }`.
Order history requires a signed-in shopper.

## Order detail

```http
GET /shop/api/orders/{id}/
```

Use on payment screen and order confirmation. Includes `lines[]`, `payments[]`, `shipping_address`. `{id}` accepts the numeric order **id or order number** — route with whichever value you stored at checkout.
For a guest order, send the checkout response's `guest_access_token` as `X-Order-Token` (or use the placing cart session while it remains valid).

Fixture: [order-detail.json](fixtures/order-detail.json)

## Receipt

Get-or-creates the commercial invoice for the order (`uuid` `order-{number}`) and returns invoice JSON (items, nested `fiscal`, `can_edit`).

```http
GET /shop/api/orders/{id-or-number}/receipt/
```

Commercial PDF:

```http
GET /shop/api/orders/100000901/receipt/?format=pdf&document=receipt
```

Legacy `/orders/{id}/invoice/` redirects to `/receipt/`.

Fixture: [order-receipt.json](fixtures/order-receipt.json)

The same guest-order access rules apply to receipts. Do not expose `guest_access_token` in public URLs or logs.

## Order confirmation screen

1. `GET /shop/api/orders/{order_id}/` on mount.
2. Show `number`, `status`, lines, totals, `shipping_address`.
3. Receipt: `GET …/receipt/?format=pdf&document=receipt`.
4. If any `lines[].product.is_digital` and order is paid → [DIGITAL-ASSETS.md](DIGITAL-ASSETS.md).

## Resume incomplete payment

From order list/detail, if `payments[].status` is actionable ([status-map.json](status-map.json)), show the payment UI and continue capture as needed. If a capture request times out, refresh the order before submitting capture again; payment capture does not promise idempotent retries.

## Guest order handoff

### Claim a guest order after sign-in

Persist `guest_access_token` from the guest checkout response and send it as `X-Order-Token` when reading the order, payment state or receipt. After sign-in, call `GET /shop/api/start-session/` with the same `Session-Id`, then claim the order:

```http
POST /shop/api/orders/{id-or-number}/claim/
Authorization: Bearer {ACCESS_TOKEN}
X-Partner-Id: {PARTNER_ID}
X-Order-Token: {GUEST_ACCESS_TOKEN}
```

Contract:

- **No request body** — an empty POST. Do not post an order object.
- `X-Order-Token` (the signed `guest_access_token`) is **required**; the placing `Session-Id` alone is not accepted here.
- **200** returns the full order, now owned by the shopper; deferred guest provisioning (e.g. digital downloads) is replayed server-side.
- **401** if not signed in. **403** `{"detail": "A valid order token is required to claim this order."}` for a missing/invalid token, or `{"detail": "This order belongs to another account."}` if a different user owns it. **404** for an unknown id/number.
- **Idempotent:** claiming your own already-claimed order returns `200` unchanged — safe to retry.

## Cancel your own order

```http
POST /shop/api/orders/{id-or-number}/cancel/
Authorization: Bearer {ACCESS_TOKEN}
X-Partner-Id: {PARTNER_ID}
```

- **No request body.** Bearer sign-in required; guest orders must be claimed first (above).
- Only the owner can cancel: someone else's order returns **404**.
- **200** returns the order with status cancelled. **409** `{"detail": "This order can no longer be cancelled."}` when the current status does not allow it (e.g. completed/shipped/already cancelled — so a second cancel returns 409). **404** for unknown ids.

## Status reference

| Order `status` | Typical meaning |
| -------------- | --------------- |
| `Pending` | Placed; payment may still be due |
| `payment_authorized` / `Authorized` | Paid or authorized |
| `Shipped` | Fulfilled |
| `Canceled` | Cancelled |

Payment statuses for capture: see [status-map.json](status-map.json).
