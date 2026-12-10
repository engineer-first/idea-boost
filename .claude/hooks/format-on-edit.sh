#!/usr/bin/env bash
set -uo pipefail

PAYLOAD=$(cat)
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
FILE=$(jq -r '.tool_input.file_path // empty' <<<"$PAYLOAD")

[[ -z "$FILE" ]] && exit 0

case "$FILE" in
  "$PROJECT_DIR"/*) ;;
  *) exit 0 ;;
esac

# 拡張子ごとの振り分け・除外パス判定は scripts/format-file.sh に一本化されている
# (git の pre-commit とも共有する)。ここでは stdin の JSON の解析だけを行い、
# 実際の整形はそちらに委譲する。
bash "$PROJECT_DIR/scripts/format-file.sh" "$FILE" >&2 || true
exit 0
