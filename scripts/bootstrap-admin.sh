#!/usr/bin/env bash
set -euo pipefail
: "${API_URL:?Set API_URL to the deployed Worker base URL}"
: "${BOOTSTRAP_SECRET:?Set BOOTSTRAP_SECRET to the temporary Worker secret}"
: "${ADMIN_USERNAME:?Set ADMIN_USERNAME}"
: "${ADMIN_DISPLAY_NAME:?Set ADMIN_DISPLAY_NAME}"
: "${ADMIN_PASSWORD:?Set ADMIN_PASSWORD (minimum 12 characters)}"
curl --fail-with-body -X POST "${API_URL%/}/api/auth/bootstrap" \
  -H 'Content-Type: application/json' -H "X-Bootstrap-Secret: ${BOOTSTRAP_SECRET}" \
  --data "$(python3 -c 'import json,os; print(json.dumps({"username":os.environ["ADMIN_USERNAME"],"display_name":os.environ["ADMIN_DISPLAY_NAME"],"password":os.environ["ADMIN_PASSWORD"]}))')"
