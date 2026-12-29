#!/usr/bin/env bash
# この worktree の Claude Code に、idea-boost の作業で使わない物を最初から載せない。Orca の Setup Script と scripts/setup-worktree.sh から呼ぶ。
#
# - 載る物は会話の最初と圧縮のたびに入り、サブエージェントにも入る。2026-12-07〜29 の idea-boost の会話 553 本で
#   使われた物だけを残した（数え直すときは npm run context:usage）。
# - 書くのは git に入らない .claude/settings.local.json だけ。共有の .claude/settings.json は変えない。
# - 動くのは、ループの Mac mini（1Password のサービスアカウントがある）で Orca が作った worktree だけ。
#   メンバーの PC では何もしない。
# - すでにある設定は残して足すだけ。読めない中身なら触らず、理由を標準エラーに出して正常に終わる。
# - 1 つの作業フォルダで戻したいときは、そこの .claude/settings.local.json から行を消して会話を始め直す。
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

# ループの run（Orca が auto-ib-<ループ>-run-… と名付ける）は人が見ていないので、人に選んでもらう道具も外す
loop=false
if [[ "$(basename "$ORCA_WORKTREE_PATH")" == auto-ib-* ]]; then loop=true; fi

# ユーザーの skill の名前。説明まで載せるのは下の $described だけで、残りは名前だけにする（呼べば使える）
user_skills="$(find "$HOME/.claude/skills" -mindepth 1 -maxdepth 1 ! -name '.*' ! -name synced 2>/dev/null |
  sed 's|.*/||' | sort | jq -R . | jq -s .)" || user_skills='[]'

mkdir -p .claude
tmp="$(mktemp .claude/settings.local.json.XXXXXX)"
trap 'rm -f "$tmp"' EXIT

current='{}'
if [[ -e "$settings" ]]; then
  current="$(cat "$settings")"
fi

# 書きかけを Claude Code に読ませないよう、別のファイルに書いてから mv で置く
jq -s --argjson loop "$loop" --argjson userSkills "$user_skills" '
  # 使うもの（cloudflare・Ideaboost MCP・context7）はここに入れない
  (([
    "Canva", "Claude Docs", "ElevenLabs", "ElevenLabs (2)", "Gmail", "Google Calendar", "Google Docs",
    "Google Drive", "Google Sheets", "Google Slides", "Granola", "datadog", "github", "kobe-student-hub"
  ] | map("claude.ai \(.)")) + ["ksh-docs", "claude-in-chrome"]) as $servers
  | (["cloudflare@synced", "engineering@synced"]
    + if $loop then ["akapen@akapen", "bestofn@bestofn", "shiwake@shiwake", "tenaoshi@tenaoshi"] else [] end
  ) as $plugins
  | (if $loop then ["orca-cli"] else [
      "agent-reach", "artifact-publish", "github-media", "google-links", "impeccable", "mekiki", "model-names",
      "op-login", "orca-cli", "orchestration", "pr-artifact", "pr-wait", "sns-research", "token-issuer"
    ] end) as $described
  # Claude Code と claude.ai に付いてくる skill のうち、使われていない物
  | ((["android-widget-builder", "built-in-browser", "chrome-browser", "computer-use", "deep-research", "docs",
      "docx", "google-workspace", "import-memory", "iphone-widget-builder", "morning", "pdf", "pptx",
      "skill-creator", "xlsx"] | map("anthropic-skills:\(.)")) + [
      "claude-api", "claude-approvals", "claude-in-chrome", "dataviz", "eval-builder", "fewer-permission-prompts",
      "init", "keybindings-help", "loop", "plugin-authoring", "run", "schedule", "security-review",
      "ship-local", "simplify", "steward", "update-config", "workflow-authoring"
    ] + if $loop then ["code-review"] else [] end) as $bundled
  | if length == 1 and (.[0] | type) == "object" then .[0] else error("not an object") end
  | (.deniedMcpServers // []) as $denied
  | if ($denied | type) == "array" then . else error("not an array") end
  | .deniedMcpServers = $denied + ([$servers[] | { serverName: . }] - $denied)
  | .enabledPlugins = ([$plugins[] | { key: ., value: false }] | from_entries) + (.enabledPlugins // {})
  | .skillOverrides =
      ([($userSkills - $described + $bundled)[] | { key: ., value: "name-only" }] | from_entries)
      + (.skillOverrides // {})
  # 人に見せる 1 枚は artifact-publish で出すので、claude.ai の Artifact の道具は使わない
  | if has("enableArtifact") then . else .enableArtifact = false end
  | if $loop then
      (.permissions.deny // []) as $deny
      | .permissions.deny = $deny + (["AskUserQuestion", "ReportFindings", "Workflow"] - $deny)
    else . end
' <<<"$current" >"$tmp" 2>/dev/null || skip "中身を JSON の設定として読めません。"

if ! cmp -s "$tmp" "$settings"; then
  mv "$tmp" "$settings"
fi
echo "==> 使わない道具・コネクタ・skill の説明を外しました（${settings}）"
