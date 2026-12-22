#!/usr/bin/env bash
# この worktree の Claude Code に、使わない claude.ai コネクタを載せない。scripts/setup-worktree.sh から呼ぶ。
#
# - コネクタの道具名と説明は会話の最初と圧縮のたびに載り、1 会話で数万トークンになる（2026-12-22）。
#   使うもの（cloudflare・Ideaboost MCP・kobe-student-hub）は下の一覧に入れない。
# - 書くのは git に入らない .claude/settings.local.json だけ。共有の .claude/settings.json は変えない。
# - 動くのは、ループの Mac mini（1Password のサービスアカウントがある）で Orca が作った worktree だけ。
#   メンバーの PC では何もしない。
# - すでにある設定は残して足すだけ。読めない中身なら触らず、理由を標準エラーに出して正常に終わる。
set -euo pipefail

cd "$(dirname "$0")/.."

readonly settings=".claude/settings.local.json"

[[ -n "${ORCA_WORKTREE_PATH:-}" ]] || exit 0
if [[ -z "${OP_SERVICE_ACCOUNT_TOKEN:-}" ]]; then
  # 項目があるかだけを見る。-w を付けないので値は読まない
  security find-generic-password -s op-service-account-token >/dev/null 2>&1 || exit 0
fi

skip() {
  echo "warning: $settings は変えません。$1" >&2
  exit 0
}

command -v jq >/dev/null 2>&1 || skip "jq がありません。"

mkdir -p .claude
tmp="$(mktemp .claude/settings.local.json.XXXXXX)"
trap 'rm -f "$tmp"' EXIT

current='{}'
if [[ -e "$settings" ]]; then
  current="$(cat "$settings")"
fi

# 書きかけを Claude Code に読ませないよう、別のファイルに書いてから mv で置く
jq -s '
  [
    "Canva", "Claude Docs", "ElevenLabs", "ElevenLabs (2)", "Gmail", "Google Calendar", "Google Docs",
    "Google Drive", "Google Sheets", "Google Slides", "Granola", "datadog", "github"
  ] as $unused
  | if length == 1 and (.[0] | type) == "object" then .[0] else error("not an object") end
  | (.deniedMcpServers // []) as $denied
  | if ($denied | type) == "array" then . else error("not an array") end
  | .deniedMcpServers = $denied + ([$unused[] | { serverName: "claude.ai \(.)" }] - $denied)
' <<<"$current" >"$tmp" 2>/dev/null || skip "中身を JSON の設定として読めません。"

if ! cmp -s "$tmp" "$settings"; then
  mv "$tmp" "$settings"
fi
echo "==> 使わない claude.ai コネクタを外しました（${settings}）"
