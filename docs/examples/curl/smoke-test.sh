#!/usr/bin/env bash
# Minimal smoke test — partner categories + basket (requires curl + uuidgen on macOS/Linux)
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
HOSTNAME="$(python3 -c 'import sys, urllib.parse; print(urllib.parse.urlparse(sys.argv[1]).hostname or "")' "$API_BASE")"
UUID="$(uuidgen 2>/dev/null | tr '[:upper:]' '[:lower:]' || python3 -c 'import uuid; print(uuid.uuid4())')"
SESSION_ID="SID:ANON:${HOSTNAME}:${UUID}"

echo "==> GET /shop/api/partners/${PARTNER_ID}/ (profile + gating)"
curl -sS --fail-with-body "${API_BASE}/shop/api/partners/${PARTNER_ID}/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Accept: application/json" \
  | head -c 400
echo ""

echo "==> GET /shop/api/partners/${PARTNER_ID}/categories/ (menu)"
curl -sS --fail-with-body "${API_BASE}/shop/api/partners/${PARTNER_ID}/categories/" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Accept: application/json" \
  | head -c 400
echo ""

echo "==> GET /shop/api/basket/?partner=${PARTNER_ID}"
curl -sS --fail-with-body "${API_BASE}/shop/api/basket/?partner=${PARTNER_ID}" \
  -H "X-Partner-Id: ${PARTNER_ID}" \
  -H "Session-Id: ${SESSION_ID}" \
  -H "Accept: application/json"
echo ""

echo "OK — Session-Id: ${SESSION_ID}"
