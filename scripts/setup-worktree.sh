#!/usr/bin/env bash

set -euo pipefail

readonly project_dir="$(git rev-parse --show-toplevel)"

cd "$project_dir"

# ループの Mac mini では、Orca の Setup Script が起動の前に済ませている（README の「Orca の worktree」）。
# ここは手で走らせ直した時のため。setup は Claude Code の起動と並ぶので、ここからでは間に合わない
bash scripts/trim-agent-startup.sh || echo "warning: 使わない道具を外せませんでした。setup は続けます。" >&2

if ! command -v mise >/dev/null 2>&1; then
  echo "error: mise が見つかりません。https://mise.jdx.dev/ からインストールしてください。" >&2
  exit 1
fi

# node_modules は package-lock.json ごとに 1 つだけ保存し、APFS の clone（cp -c）で各 worktree へ配る。
# clone は書き換えるまで元とディスク上の実体を共有するので、worktree が何個あっても 1 個分で済む。
# ループは run ごとに worktree を作るため、npm ci だと 1 個約 1.7GB ずつ増えてディスクが尽きた（2026-11-25）。
# clone できない環境（macOS 以外・別ボリューム）や、すでに node_modules がある再実行では従来どおり npm ci。
readonly modules_cache_root="${IDEA_BOOST_MODULES_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/idea-boost/node_modules}"
readonly modules_cache_keep=3

# node_modules の中のファイルとフォルダの数。キャッシュの .complete に書き、複製の後に同じ数かを確かめる。
# ほかの setup が古いキャッシュを消している途中に複製すると、cp は成功を返すのに中身が欠ける（2026-12-12）。
count_entries() {
  find "$1" | wc -l | tr -d ' '
}

# package-lock.json のパッケージが $1 にそろっているか。数だけでは、欠けた後に数えたキャッシュを見分けられない。
# 同じ場所で npm ci が 2 つ重なると、npm ci は成功を返すのにパッケージごと欠ける（2026-12-23）。
# この OS に入れない optional は package-lock.json からは分からないので、npm が入れた物の一覧（.package-lock.json）で見る。
modules_complete() {
  mise exec -- node -e '
    const { readFileSync, statSync } = require("node:fs");
    const dir = process.argv[1];
    const packages = (file) => Object.entries(JSON.parse(readFileSync(file, "utf8")).packages);
    const expected = [
      ...packages("package-lock.json").filter(([, p]) => !p.optional),
      ...packages(`${dir}/.package-lock.json`),
    ];
    for (const [path] of expected) {
      if (!path.startsWith("node_modules/")) continue;
      const file = `${dir}/${path.slice("node_modules/".length)}/package.json`;
      if (statSync(file).size === 0) throw new Error(file);
    }
  ' "$1" 2>/dev/null
}

modules_key() {
  {
    # 中身を確かめずに保存していた頃のキャッシュを使わない（2026-12-23）
    echo v2
    cat package-lock.json .npmrc
    mise exec -- node --version
    uname -sm
  } | shasum -a 256 | cut -c1-16
}

# 保存したキャッシュが、数（$2 のファイル）もパッケージもそろっているか
entry_intact() {
  [[ "$(count_entries "$1/node_modules" 2>/dev/null)" == "$(cat "$2" 2>/dev/null)" ]] &&
    modules_complete "$1/node_modules"
}

save_modules_cache() {
  local entry="$1"
  # mkdir が成功した 1 つの setup だけが書く。読む側は .complete が付くまで使わない
  mkdir -p "$modules_cache_root"
  mkdir "$entry" 2>/dev/null || return 0
  # 複製の前に数えた元の数を書き、複製した側と比べる。複製の間にほかの npm ci が元を消しても保存しない。
  # .complete は数を書き終えてから mv で置く。書きかけの空の .complete を読む側に見せない
  if count_entries node_modules >"$entry/.complete.tmp" 2>/dev/null &&
    cp -cRp node_modules "$entry/node_modules" 2>/dev/null &&
    entry_intact "$entry" "$entry/.complete.tmp" &&
    mv "$entry/.complete.tmp" "$entry/.complete"; then
    echo "==> node_modules をキャッシュに保存しました"
  else
    rm -rf "$entry"
    return 0
  fi
  # 新しい順に modules_cache_keep 個だけ残す。書きかけ（.complete なし）は 1 時間たったものだけ消す
  local old
  while IFS= read -r old; do
    rm -rf "${old%/.complete}"
  done < <(ls -1t "$modules_cache_root"/*/.complete 2>/dev/null | tail -n +$((modules_cache_keep + 1)))
  find "$modules_cache_root" -mindepth 1 -maxdepth 1 -type d -mmin +60 \
    -exec test ! -e '{}/.complete' ';' -exec rm -rf '{}' + 2>/dev/null || true
}

# npm ci は、書けなかったファイルがあっても警告（TAR_ENTRY_ERROR）だけで成功を返すことがある。
# 戻り値は、npm ci が失敗したらその値、成功でも警告が出ていれば 100。
npm_ci() {
  local codes=(0 0)
  mise exec -- npm ci 2>&1 |
    LC_ALL=C awk '{ print; fflush() } /TAR_ENTRY_ERROR/ { bad = 1 } END { exit bad }' ||
    codes=("${PIPESTATUS[@]}")
  if [[ "${codes[0]}" != 0 ]]; then return "${codes[0]}"; fi
  if [[ "${codes[1]}" != 0 ]]; then return 100; fi
}

install_packages() {
  local entry=""
  if [[ "$(uname -s)" == Darwin && ! -e node_modules ]]; then
    entry="$modules_cache_root/$(modules_key)"
    if [[ -f "$entry/.complete" ]]; then
      # 先に使った印を付け、複製している間にほかの setup の整理で消されないようにする
      touch "$entry/.complete" 2>/dev/null || true
      if modules_complete "$entry/node_modules" &&
        cp -cRp "$entry/node_modules" node_modules 2>/dev/null &&
        [[ "$(count_entries node_modules)" == "$(cat "$entry/.complete")" ]]; then
        echo "==> node_modules をキャッシュから複製しました（npm ci を省略）"
        # npm ci なら自動で走るルートの postinstall だけを実行する
        mise exec -- npm run postinstall --if-present
        return
      fi
      # 複製した側だけが欠けた（空きが無い・同じ場所で npm ci が動いた）なら、キャッシュは残す
      if entry_intact "$entry" "$entry/.complete"; then
        echo "==> キャッシュから複製しきれなかったので、npm ci で入れ直します"
      else
        echo "==> キャッシュの node_modules が欠けていたので、npm ci で作り直します"
        rm -rf "$entry" || true
      fi
      # ほかの npm ci が書いている途中だと消しきれない。残りは npm ci が片づける
      rm -rf node_modules || true
    fi
  fi
  local status=0
  npm_ci || status=$?
  if [[ "$status" != 0 && "$status" != 100 ]]; then return "$status"; fi
  if [[ "$status" == 100 ]] || ! modules_complete node_modules; then
    echo "warning: node_modules が欠けています。キャッシュには保存しません。ほかの npm ci が動いていないことと空き容量を確かめ、npm ci をやり直してください。" >&2
  elif [[ -n "$entry" ]]; then
    save_modules_cache "$entry"
  fi
}

echo "==> git の hooks（.githooks/）を入れます"
git config core.hooksPath .githooks

echo "==> mise のツールを準備します"
mise install

# .env.local と workers/.dev.vars を作る。1Password を読める Mac mini では .env.tpl の値も入れる
bash scripts/worktree-env.sh

echo "==> npm パッケージをインストールします"
install_packages

echo "==> ローカル D1 migration を適用します"
# Orca の setup は端末（TTY）で動くため、wrangler の確認プロンプトで止まらないよう db:migrate は --force で適用する
mise exec -- npm run db:migrate

echo "==> worktree のセットアップが完了しました"
