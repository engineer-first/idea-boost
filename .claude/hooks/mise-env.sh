#!/usr/bin/env bash
# Claude Code の Bash は、起動した時の PATH を使い続け、ディレクトリごとの mise.toml を読まない。
# そのままでは、mise.toml で固定した npm ではなく、利用者の全体設定の Node に同梱の npm が動く。
# セッション開始時に mise の環境を CLAUDE_ENV_FILE へ書き、以後の Bash がこのリポジトリの
# Node・npm・tbls を使うようにする（docs/development/dependencies.md の Node.jsとnpm）。
set -uo pipefail

[[ -n "${CLAUDE_ENV_FILE:-}" ]] || exit 0
command -v mise >/dev/null 2>&1 || exit 0
cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" || exit 0

# 版が上がった直後は未導入のことがあるので先に入れる。失敗しても会話は止めない
mise install --quiet >/dev/null 2>&1 || true
mise env -s bash >>"$CLAUDE_ENV_FILE" 2>/dev/null || true
exit 0
