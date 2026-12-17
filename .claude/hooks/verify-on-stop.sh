#!/usr/bin/env bash
# 返答を終える前に、変更に関係する lint・型・テストを回す。中身は git の pre-push と共有する
# scripts/verify-changes.sh。通った作業ツリーは記録され、push のときに同じ検査を繰り返さない。
set -uo pipefail

PAYLOAD=$(cat)
STOP_HOOK_ACTIVE=$(jq -r '.stop_hook_active // false' <<<"$PAYLOAD")

# Stop フック起因の継続中に再実行すると無限ループになるためスキップする
[[ "$STOP_HOOK_ACTIVE" == "true" ]] && exit 0

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$PROJECT_DIR" || exit 0
[[ -f scripts/verify-changes.sh ]] || exit 0

# 2 分に収める範囲だけ回す（Worker のテストは push と CI。docs/development/guardrails.md）
VERIFY_SCOPE=stop bash scripts/verify-changes.sh
