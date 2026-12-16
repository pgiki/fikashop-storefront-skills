#!/usr/bin/env bash
# Place a cash/COD order from the current basket.
# This assumes the basket already contains an available product and that the
# store/deployment has enabled cash checkout and the selected shipping method.
set -euo pipefail

API_BASE="${API_BASE:-https://api.fikashop.app}"
PARTNER_ID="${PARTNER_ID:?Set PARTNER_ID supplied for your store}"
SESSION_ID="${SESSION_ID:?Set the persistent SESSION_ID used for the basket}"
BASKET_ID="${BASKET_ID:?Set the current basket id}"
SHIPPING_METHOD_CODE="${SHIPPING_METHOD_CODE:?Set a code returned by shipping-methods}"
IDEMPOTENCY_KEY="${IDEMPOTENCY_KEY:?Set a UUID key; reuse only for this checkout attempt}"
COUNTRY="${COUNTRY:?Set the delivery country as ISO-2, e.g. TZ}"
FIRST_NAME="${FIRST_NAME:?Set the delivery first name}"
LAST_NAME="${LAST_NAME:?Set the delivery last name}"
LINE1="${LINE1:?Set the delivery address line}"
CITY="${CITY:?Set the delivery city}"
PHONE_NUMBER="${PHONE_NUMBER:?Set the delivery phone number}"
POSTCODE="${POSTCODE:-}"
NOTES="${NOTES:-}"
GUEST_EMAIL="${GUEST_EMAIL:-}"
LONGITUDE="${LONGITUDE:-}"
LATITUDE="${LATITUDE:-}"

export BASKET_ID SHIPPING_METHOD_CODE COUNTRY FIRST_NAME LAST_NAME LINE1 CITY
export PHONE_NUMBER POSTCODE NOTES GUEST_EMAIL LONGITUDE LATITUDE

payload="$(mktemp "${TMPDIR:-/tmp}/fikashop-checkout.XXXXXX")"
trap 'rm -f "$payload"' EXIT

python3 - "$payload" <<'PY'
import json
import os
import sys

address = {
    "country": os.environ["COUNTRY"].upper(),
    "first_name": os.environ["FIRST_NAME"],
    "last_name": os.environ["LAST_NAME"],
    "line1": os.environ["LINE1"],
    "line4": os.environ["CITY"],
    "phone_number": os.environ["PHONE_NUMBER"],
}
if os.environ.get("POSTCODE"):
    address["postcode"] = os.environ["POSTCODE"]
if os.environ.get("NOTES"):
    address["notes"] = os.environ["NOTES"]
if os.environ.get("LONGITUDE") or os.environ.get("LATITUDE"):
    if not os.environ.get("LONGITUDE") or not os.environ.get("LATITUDE"):
        raise SystemExit("Set both LONGITUDE and LATITUDE, or omit both.")
    address["location"] = {
        "type": "Point",
        "coordinates": [float(os.environ["LONGITUDE"]), float(os.environ["LATITUDE"])],
    }

body = {
    "basket": int(os.environ["BASKET_ID"]),
    "shipping_method_code": os.environ["SHIPPING_METHOD_CODE"],
    "shipping_address": address,
    "payment": {
        "cash": {
            "enabled": True,
            "variant": "cash",
            "input_fields": {},
        }
    },
}
if os.environ.get("GUEST_EMAIL"):
    body["guest_email"] = os.environ["GUEST_EMAIL"]

with open(sys.argv[1], "w", encoding="utf-8") as output:
    json.dump(body, output)
PY

args=(-sS --fail-with-body -X POST "${API_BASE}/shop/api/checkout/?partner=${PARTNER_ID}"
  -H "X-Partner-Id: ${PARTNER_ID}"
  -H "Session-Id: ${SESSION_ID}"
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}"
  -H "Content-Type: application/json"
  -H "Accept: application/json"
  --data-binary "@${payload}")
if [[ -n "${ACCESS_TOKEN:-}" ]]; then
  args+=(-H "Authorization: Bearer ${ACCESS_TOKEN}")
fi
curl "${args[@]}"
echo ""
