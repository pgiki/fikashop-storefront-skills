#!/usr/bin/env bash
# Remove a promo code and print the refreshed basket.
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
SESSION_ID="${SESSION_ID:?Set the persistent SESSION_ID for the current cart}"
VOUCHER_CODE="${VOUCHER_CODE:?Set VOUCHER_CODE to remove}"
ENCODED_CODE="$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$VOUCHER_CODE")"

curl -sS --fail-with-body -X DELETE \
  "${API_BASE}/shop/api/basket/vouchers/${ENCODED_CODE}/?partner=${PARTNER_ID}" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Accept: application/json"
echo ""
