#!/usr/bin/env bash
# Poll payment state — requires ORDER_ID plus at least one access credential:
# the placing SESSION_ID, ORDER_TOKEN (guest_access_token), or ACCESS_TOKEN (Bearer).
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
ORDER_ID="${ORDER_ID:?Set ORDER_ID}"
SESSION_ID="${SESSION_ID:-}"
ACCESS_TOKEN="${ACCESS_TOKEN:-}"
ORDER_TOKEN="${ORDER_TOKEN:-}"
if [[ -z "${SESSION_ID}" && -z "${ORDER_TOKEN}" && -z "${ACCESS_TOKEN}" ]]; then
  echo "Set one of SESSION_ID (placing session), ORDER_TOKEN (guest_access_token), or ACCESS_TOKEN (Bearer)." >&2
  exit 1
fi

echo "==> GET /shop/api/checkout/payment-states/${ORDER_ID}/"
args=(-sS --fail-with-body "${API_BASE}/shop/api/checkout/payment-states/${ORDER_ID}/"
  -H "X-Partner-Id: ${PARTNER_ID}"
  -H "Accept: application/json")
if [[ -n "${SESSION_ID}" ]]; then
  args+=(-H "Session-Id: ${SESSION_ID}")
fi
if [[ -n "${ACCESS_TOKEN}" ]]; then
  args+=(-H "Authorization: Bearer ${ACCESS_TOKEN}")
fi
if [[ -n "${ORDER_TOKEN}" ]]; then
  args+=(-H "X-Order-Token: ${ORDER_TOKEN}")
fi
curl "${args[@]}"

echo ""
