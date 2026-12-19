#!/usr/bin/env bash
# Retrieve a hosted checkout session from the partner server before fulfillment.
# Fulfill only when payment_status is "paid" and amounts/reference match.
# PARTNER_CHECKOUT_KEY is the server-side key created in FikaShop Admin/Mobile
# → API keys (shown once) or issued by your FikaShop operator.
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
SESSION_PUBLIC_ID="${SESSION_PUBLIC_ID:?Set the fcs_... session id returned at creation}"
PARTNER_CHECKOUT_KEY="${PARTNER_CHECKOUT_KEY:?Set the server-side hosted-checkout key}"
PLATFORM_API_KEY="${PLATFORM_API_KEY:-}"

args=(-sS --fail-with-body "${API_BASE}/shop/api/checkout/sessions/${SESSION_PUBLIC_ID}/"
  -H "X-Partner-Checkout-Key: ${PARTNER_CHECKOUT_KEY}"
  -H "Accept: application/json")
if [[ -n "${PLATFORM_API_KEY}" ]]; then
  args+=(-H "Authorization: Api-Key ${PLATFORM_API_KEY}")
fi

curl "${args[@]}"
echo ""
