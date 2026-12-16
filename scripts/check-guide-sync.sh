#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SOURCE="${FIKASHOP_API_DOC:-$ROOT/../fikashop-api/docs/storefront-integration.md}"
if [[ ! -f "$SOURCE" ]]; then
  echo "Skipped guide-source comparison: set FIKASHOP_API_DOC or check out fikashop-api beside this repo."
  grep -q '^<!-- synced from fikashop-api/docs/storefront-integration.md @ ' "$ROOT/docs/storefront-integration.md" || {
    echo "Vendored guide is missing its source marker." >&2
    exit 1
  }
  exit 0
fi

TMP="$(mktemp "${TMPDIR:-/tmp}/fikashop-guide-sync.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
FIKASHOP_API_DOC="$SOURCE" FIKASHOP_SKILL_DEST="$TMP" \
  "$ROOT/scripts/sync-integration-doc.sh"
if ! cmp -s "$TMP" "$ROOT/docs/storefront-integration.md"; then
  diff -u "$ROOT/docs/storefront-integration.md" "$TMP" || true
  echo "Vendored guide is stale; run scripts/sync-integration-doc.sh from this repo." >&2
  exit 1
fi
echo "Vendored guide matches $SOURCE"
