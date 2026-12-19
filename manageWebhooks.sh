#!/bin/bash
set -euo pipefail

# Development webhook registration only. Region is required:
#   ./manageWebhooks.sh ie
#   ./manageWebhooks.sh ni
#
# The dev tooling preflights the Convex team/project/dev deployment and bot
# identity before calling telegram:registerWebhook. It does not read Doppler,
# edit Convex env vars, write local env files, or accept production targets.

REGION="${1:-}"
if [ "$#" -ne 1 ] || { [ "$REGION" != "ie" ] && [ "$REGION" != "ni" ]; }; then
	echo "Usage: ./manageWebhooks.sh <ie|ni>" >&2
	echo "Development webhooks only; production is refused." >&2
	exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec bun --no-env-file "$SCRIPT_DIR/scripts/dev-tool.ts" webhooks --region "$REGION"
