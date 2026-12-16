#!/usr/bin/env bash
# Capture payment after checkout — requires the payment reference/token.
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
ACCESS_TOKEN="${ACCESS_TOKEN:-}"
REFERENCE="${REFERENCE:?Set payments[].reference from order}"
BILLING_PHONE="${BILLING_PHONE:-+255712345678}"

echo "==> POST /payments/process/${REFERENCE}/"
args=(-sS --fail-with-body -X POST "${API_BASE}/payments/process/${REFERENCE}/"
  -H "X-Partner-Id: ${PARTNER_ID}"
  -H "Content-Type: application/json"
  -H "Accept: application/json"
  -d "{\"action\": \"capture\", \"input_fields\": {\"billing_phone\": \"${BILLING_PHONE}\"}}")
if [[ -n "${ACCESS_TOKEN}" ]]; then
  args+=(-H "Authorization: Bearer ${ACCESS_TOKEN}")
fi
curl "${args[@]}"

echo ""
