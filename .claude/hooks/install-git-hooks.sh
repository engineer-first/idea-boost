#!/usr/bin/env bash
# git の hooks を .githooks/ から読ませる。core.hooksPath は worktree で共有されるので、
# Orca が作った新しい workspace（setup が走っていなくても）でも、ここで必ず入る。
set -uo pipefail

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}" 2>/dev/null || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0
[[ "$(git config core.hooksPath 2>/dev/null)" == ".githooks" ]] ||
  git config core.hooksPath .githooks >/dev/null 2>&1 || true
exit 0
