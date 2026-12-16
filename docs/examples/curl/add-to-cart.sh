#!/usr/bin/env bash
# Add a product to basket — requires PRODUCT_ID env var.
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
PRODUCT_ID="${PRODUCT_ID:?Set PRODUCT_ID for a product available to your store}"
HOSTNAME="$(python3 -c 'import sys, urllib.parse; print(urllib.parse.urlparse(sys.argv[1]).hostname or "")' "$API_BASE")"
UUID="$(uuidgen 2>/dev/null | tr '[:upper:]' '[:lower:]' || python3 -c 'import uuid; print(uuid.uuid4())')"
SESSION_ID="${SESSION_ID:-SID:ANON:${HOSTNAME}:${UUID}}"

# PRODUCT_ID may be a numeric id, slug or UPC — emit an int only for digits.
# Digit-only values resolve as numeric ids first on the API (then UPC/slug).
ADD_BODY="$(python3 -c 'import json, sys; v = sys.argv[1]; json.dump({"id": int(v) if v.isdigit() else v, "quantity": 1}, sys.stdout)' "$PRODUCT_ID")"

echo "==> POST /shop/api/basket/add-product/"
curl -sS --fail-with-body -X POST "${API_BASE}/shop/api/basket/add-product/?partner=${PARTNER_ID}" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -d "${ADD_BODY}"

echo ""
echo "Session-Id: ${SESSION_ID}"
