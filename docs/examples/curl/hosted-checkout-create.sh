#!/usr/bin/env bash
# Create a hosted checkout session from the partner server.
# Requires the shopper's existing SESSION_ID with an open partner basket and a
# server-side PARTNER_CHECKOUT_KEY created in FikaShop Admin/Mobile → API keys
# (shown once) or issued by your FikaShop operator.
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
SESSION_ID="${SESSION_ID:?Set the persistent SESSION_ID used for the basket}"
PARTNER_CHECKOUT_KEY="${PARTNER_CHECKOUT_KEY:?Set the server-side hosted-checkout key from FikaShop Admin/Mobile API keys}"
SUCCESS_URL="${SUCCESS_URL:?Set an allowed HTTPS success URL}"
CANCEL_URL="${CANCEL_URL:?Set an allowed HTTPS cancel URL}"
IDEMPOTENCY_KEY="${IDEMPOTENCY_KEY:-$(python3 -c 'import uuid; print(uuid.uuid4())')}"
PLATFORM_API_KEY="${PLATFORM_API_KEY:-}"

export SUCCESS_URL CANCEL_URL FAILURE_URL="${FAILURE_URL:-}" \
  CLIENT_REFERENCE_ID="${CLIENT_REFERENCE_ID:-}" METADATA_JSON="${METADATA_JSON:-}" \
  CUSTOMER_EMAIL="${CUSTOMER_EMAIL:-}" CUSTOMER_NAME="${CUSTOMER_NAME:-}" \
  CUSTOMER_PHONE="${CUSTOMER_PHONE:-}" EXPIRES_IN="${EXPIRES_IN:-}"

payload="$(mktemp "${TMPDIR:-/tmp}/fikashop-hosted-session.XXXXXX")"
trap 'rm -f "$payload"' EXIT

python3 - "$payload" <<'PY'
import json
import os
import sys

body = {
    "success_url": os.environ["SUCCESS_URL"],
    "cancel_url": os.environ["CANCEL_URL"],
}
optional = {
    "failure_url": "FAILURE_URL",
    "client_reference_id": "CLIENT_REFERENCE_ID",
    "customer_email": "CUSTOMER_EMAIL",
    "customer_name": "CUSTOMER_NAME",
    "customer_phone": "CUSTOMER_PHONE",
}
for field, env_name in optional.items():
    value = os.environ.get(env_name, "").strip()
    if value:
        body[field] = value
if os.environ.get("METADATA_JSON", "").strip():
    body["metadata"] = json.loads(os.environ["METADATA_JSON"])
if os.environ.get("EXPIRES_IN", "").strip():
    body["expires_in"] = int(os.environ["EXPIRES_IN"])

with open(sys.argv[1], "w", encoding="utf-8") as output:
    json.dump(body, output)
PY

args=(-sS --fail-with-body -X POST "${API_BASE}/shop/api/checkout/sessions/"
  -H "X-Partner-Checkout-Key: ${PARTNER_CHECKOUT_KEY}"
  -H "X-Partner-Id: ${PARTNER_ID}"
  -H "Session-Id: ${SESSION_ID}"
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}"
  -H "Content-Type: application/json"
  -H "Accept: application/json"
  --data-binary "@${payload}")
if [[ -n "${PLATFORM_API_KEY}" ]]; then
  args+=(-H "Authorization: Api-Key ${PLATFORM_API_KEY}")
fi

curl "${args[@]}"
echo ""
echo "Created/resumed with Idempotency-Key: ${IDEMPOTENCY_KEY}" >&2
