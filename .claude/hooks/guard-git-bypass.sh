#!/usr/bin/env bash
# git の hooks（.githooks/ の pre-commit・pre-push）を迂回する Bash を止める。
# 引用符の中（commit メッセージなど）は見ない。
set -uo pipefail

COMMAND=$(jq -r '.tool_input.command // empty')
[[ "$COMMAND" == *git* ]] || exit 0

deny() {
  echo "Refusing to bypass the git hooks (.githooks/): $1. Fix the failing check instead." >&2
  exit 2
}

# 引用符で囲んだ部分を消し、; && || | で区切った 1 つずつを見る
STRIPPED=$(sed -E "s/'[^']*'//g; s/\"[^\"]*\"//g" <<<"$COMMAND")
while IFS= read -r segment; do
  [[ "$segment" =~ (^|[[:space:]])git([[:space:]]|$) ]] || continue
  if [[ "$segment" =~ --no-verify ]]; then
    deny "--no-verify"
  fi
  if [[ "$segment" =~ [[:space:]]commit([[:space:]].*)?[[:space:]]-[A-Za-z]*n[A-Za-z]*([[:space:]]|$) ]]; then
    deny "git commit -n"
  fi
  # 読むのは通す。-c での上書き・消す・.githooks 以外を書くのを止める
  if [[ "$segment" =~ core\.hooksPath= || "$segment" =~ --unset ]] && [[ "$segment" =~ core\.hooksPath ]]; then
    deny "changing core.hooksPath"
  fi
  if [[ "$segment" =~ core\.hooksPath[[:space:]]+([^[:space:]]+) && "${BASH_REMATCH[1]}" != ".githooks" ]]; then
    deny "changing core.hooksPath"
  fi
done < <(sed -E 's/(\&\&|\|\||;|\|)/\n/g' <<<"$STRIPPED")

exit 0
