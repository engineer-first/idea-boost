#!/usr/bin/env bash
# Orca 内蔵ブラウザで Cookie・ストレージを消すときは、使い捨てのプロファイルのタブを --page で名指しさせる。
# --page が無いと今のタブに効き、それが Default（オーナーがほかのサイトにログインしているブラウザ）だとログインが消える。
# heredoc の本文と引用符の中（commit メッセージや PR の本文）は見ない。
set -uo pipefail

COMMAND=$(jq -r '.tool_input.command // empty')
[[ "$COMMAND" == *orca* ]] || exit 0

BLOCKED=$(
  perl -0777 -ne '
    s/<<-?\s*([\x27"]?)(\w+)\1([^\n]*)\n.*?\n\s*\2[ \t]*(?:\n|$)/$3\n/gs; # heredoc の本文（開始行の残りは見る）
    s/\\\n/ /g;                                                          # 行の継ぎ
    # 引用符の中（左から 1 回で）。二重引用符の中の $( ) とバッククォートはコマンドなので残す
    s{\x27[^\x27]*\x27|"((?:[^"\\]|\\.)*)"}{defined $1 ? "Q\n" . join("\n", grep { defined } ($1 =~ /\$\(([^()]*)\)|`([^`]*)`/g)) . "\n" : "Q"}ge;
    s/(^|\s)#[^\n]*/$1/g;                                                # コメント
    for my $seg (split /\n|&&|\|\||;|\||&|\$\(|`|\(|\)/) {
      next unless $seg =~ /(^|\s)orca\s+(cookie\s+delete|storage\s+(local|session)\s+clear)\b/;
      next if $seg =~ /\s--page(\s|=)/;
      print $2; exit;
    }
  ' <<<"$COMMAND"
)

if [[ -n "$BLOCKED" ]]; then
  echo "Refusing \"orca $BLOCKED\" without --page: it would act on the current tab, which may be the Default profile. Open the app in an isolated profile and pass --page (verify skill)." >&2
  exit 2
fi
exit 0
