#!/usr/bin/env bash
# 変更に関係する lint・型・テストを回す。Claude Code の Stop（.claude/hooks/verify-on-stop.sh）と
# git の pre-push（.githooks/pre-push）が共有する。
# 対象は develop から分かれた後の変更（commit 済みと未 commit の両方）。
# 通った作業ツリーの tree を記録し、同じ状態では 2 回目を回さない（Stop の後の push など）。
# VERIFY_SCOPE=stop（Stop から）は 2 分に収めるため Worker のテストを回さない。push で残りだけ回す。
# 失敗したら 2 で終わり、先頭の数十行だけを標準エラーに出す。
set -uo pipefail

PROJECT_DIR="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$PROJECT_DIR" || exit 0
# git の hooks から呼ばれると GIT_DIR などが渡ってくる。残すとテストの中の git が
# このリポジトリを指し、テスト用の commit や config がここに書かれる。以後は cwd から探させる
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

# 失敗したときに返す行数の上限。長いログを読み込ませない。
MAX_LINES=80
STAMP="$(git rev-parse --git-path ib-verified-tree)"
STOP_STAMP="$(git rev-parse --git-path ib-verified-tree-stop)"
SCOPE="${VERIFY_SCOPE:-}"

# 基点: 指定が無ければ origin/develop との分岐点。無ければ HEAD（未 commit の変更だけ）。
BASE="${VERIFY_BASE:-}"
if [[ -z "$BASE" ]]; then
  BASE=$(git merge-base HEAD origin/develop 2>/dev/null || git rev-parse --verify -q HEAD || true)
fi
# commit が 1 つも無いリポジトリでは空の tree を基点にする
[[ -n "$BASE" ]] || BASE=$(git hash-object -t tree /dev/null)

# 作業ツリー全体（未追跡も含む）を tree にした値。index は汚さない。
worktree_tree() {
  local index
  index=$(mktemp)
  cp "$(git rev-parse --git-path index)" "$index" 2>/dev/null || rm -f "$index"
  GIT_INDEX_FILE="$index" git add -A >/dev/null 2>&1 &&
    GIT_INDEX_FILE="$index" git write-tree 2>/dev/null
  rm -f "$index"
}

TREE=$(worktree_tree)
if [[ -n "$TREE" && -f "$STAMP" && "$(cat "$STAMP")" == "$TREE" ]]; then
  exit 0
fi
# Stop の範囲が通った tree なら、push では残り（Worker のテスト）だけを回す
STOP_DONE=false
if [[ -n "$TREE" && -f "$STOP_STAMP" && "$(cat "$STOP_STAMP")" == "$TREE" ]]; then
  [[ "$SCOPE" == "stop" ]] && exit 0
  STOP_DONE=true
fi

# 基点からの変更（削除は除く）と未追跡のファイル。日本語・空白を含む名前もそのまま扱う。
CHANGED=()
while IFS= read -r -d '' file; do
  CHANGED+=("$file")
done < <(
  {
    git -c core.quotepath=off diff --name-only -z --diff-filter=d "$BASE" -- 2>/dev/null
    git -c core.quotepath=off ls-files --others --exclude-standard -z 2>/dev/null
  } | sort -zu
)
DELETED_TS=$(git -c core.quotepath=off diff --name-only --diff-filter=D "$BASE" -- '*.ts' '*.tsx' '*.mts' '*.cts' 2>/dev/null || true)

if [[ ${#CHANGED[@]} -eq 0 && -z "$DELETED_TS" ]]; then
  [[ -n "$TREE" ]] && printf '%s\n' "$TREE" >"$STAMP"
  exit 0
fi

LINT_FILES=()
TS_FILES=()
for file in "${CHANGED[@]+"${CHANGED[@]}"}"; do
  case "$file" in
    *.ts | *.tsx | *.mts | *.cts | *.js | *.mjs | *.cjs | *.json | *.jsonc | *.css | *.md) LINT_FILES+=("$file") ;;
  esac
  case "$file" in
    *.ts | *.tsx | *.mts | *.cts) TS_FILES+=("$file") ;;
  esac
done

BIN="$PROJECT_DIR/node_modules/.bin"
# biome は md を扱わないので、知らない拡張子は黙って飛ばさせる
LINT_CMD="${VERIFY_LINT_CMD:-$BIN/biome check --no-errors-on-unmatched --files-ignore-unknown=true}"
BOUNDARIES_CMD="${VERIFY_BOUNDARIES_CMD:-$BIN/ast-grep scan}"
TYPECHECK_CMD="${VERIFY_TYPECHECK_CMD:-npm run typecheck --silent}"
RELATED_CMD="${VERIFY_RELATED_CMD:-node --no-warnings scripts/related-specs.mts}"
UNIT_CMD="${VERIFY_UNIT_CMD:-$BIN/vitest run --reporter=minimal --passWithNoTests}"
WORKERS_CMD="${VERIFY_WORKERS_CMD:-npm run gen:room-do-migrations --silent >/dev/null && $BIN/vitest run --reporter=minimal --passWithNoTests --config vitest.workers.config.mts}"

# 出力の先頭 MAX_LINES 行だけを返す。色の制御文字は落とす。
print_short() {
  local text total
  text=$(sed -e $'s/\x1b\\[[0-9;]*m//g' <<<"$1")
  total=$(wc -l <<<"$text" | tr -d ' ')
  head -n "$MAX_LINES" <<<"$text" >&2
  if ((total > MAX_LINES)); then
    echo "…（残り $((total - MAX_LINES)) 行を省略。全文は同じコマンドを手元で実行する）" >&2
  fi
}

# $1: 失敗時の見出し、$2: コマンド、以降: コマンドへ渡すファイル
run_step() {
  local label="$1" cmd="$2" output
  shift 2
  if ! output=$(bash -c "$cmd \"\$@\"" verify-changes "$@" 2>&1); then
    if [[ "$label" == "Typecheck" ]] && grep -q 'error TS' <<<"$output"; then
      output=$(grep 'error TS' <<<"$output")
    fi
    print_short "$output"
    echo "$label failed. Fix the failures before finishing." >&2
    exit 2
  fi
}

if [[ "$STOP_DONE" == false && ${#LINT_FILES[@]} -gt 0 ]]; then
  run_step "Lint" "$LINT_CMD" "${LINT_FILES[@]}"
fi
if [[ "$STOP_DONE" == false && ${#TS_FILES[@]} -gt 0 ]]; then
  run_step "Boundaries" "$BOUNDARIES_CMD" "${TS_FILES[@]}"
fi
if [[ "$STOP_DONE" == false && (${#TS_FILES[@]} -gt 0 || -n "$DELETED_TS") ]]; then
  run_step "Typecheck" "$TYPECHECK_CMD"
fi

UNIT_SPECS=()
WORKERS_SPECS=()
if [[ ${#CHANGED[@]} -gt 0 ]]; then
  RELATED_ERR=$(mktemp)
  if ! RELATED=$(bash -c "$RELATED_CMD \"\$@\"" verify-changes "${CHANGED[@]}" 2>"$RELATED_ERR"); then
    print_short "$(cat "$RELATED_ERR")"
    rm -f "$RELATED_ERR"
    echo "Choosing related tests failed. Fix the failures before finishing." >&2
    exit 2
  fi
  rm -f "$RELATED_ERR"
  while IFS= read -r spec; do
    case "$spec" in
      "") ;;
      # 本物の外部・重い計測は CI と専用のコマンドで回す
      *.verification.spec.ts | *.preview.spec.ts | *.perf.spec.ts | tests/*) ;;
      workers/*) WORKERS_SPECS+=("$spec") ;;
      *) UNIT_SPECS+=("$spec") ;;
    esac
  done <<<"$RELATED"
fi

if [[ "$STOP_DONE" == false && ${#UNIT_SPECS[@]} -gt 0 ]]; then
  run_step "Tests" "$UNIT_CMD" "${UNIT_SPECS[@]}"
fi
if [[ "$SCOPE" == "stop" ]]; then
  [[ -n "$TREE" ]] && printf '%s\n' "$TREE" >"$STOP_STAMP"
  exit 0
fi
if [[ ${#WORKERS_SPECS[@]} -gt 0 ]]; then
  run_step "Worker tests" "$WORKERS_CMD" "${WORKERS_SPECS[@]}"
fi

[[ -n "$TREE" ]] && printf '%s\n' "$TREE" >"$STAMP"
exit 0
