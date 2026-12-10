#!/usr/bin/env bash
# git の hooks（.githooks/ の pre-commit・pre-push）を迂回する Bash を止める。
# heredoc の本文・引用符の中（commit メッセージや PR の本文）と、リダイレクトの先は見ない。
set -uo pipefail

COMMAND=$(jq -r '.tool_input.command // empty')
[[ "$COMMAND" == *git* ]] || exit 0

REASON=$(
  perl -0777 -ne '
    s/<<-?\s*([\x27"]?)(\w+)\1.*?\n\s*\2[ \t]*(?:\n|$)/\n/gs; # heredoc の本文
    s/\\\n/ /g;                                               # 行の継ぎ
    s/\x27[^\x27]*\x27/Q/g;                                   # 引用符の中
    s/"(?:[^"\\]|\\.)*"/Q/g;
    s/\d*>>?&?\s*\S+//g;                                      # リダイレクト
    for my $seg (split /\n|&&|\|\||;|\|/) {
      next unless $seg =~ /(^|\s)git(\s|$)/;
      if ($seg =~ /--no-verify/) { print "--no-verify"; exit }
      if ($seg =~ /\bgit(\s+-[cC]\s+\S+)*\s+commit\b.*\s-[apionqvsezm]*n[apionqvsezm]*(\s|$)/) {
        print "git commit -n"; exit
      }
      next unless $seg =~ /core\.hooksPath/;
      if ($seg =~ /core\.hooksPath=/ || $seg =~ /(--unset(-all)?|\sunset)\s+core\.hooksPath/) {
        print "changing core.hooksPath"; exit
      }
      if ($seg =~ /core\.hooksPath\s+(\S+)/ && $1 ne ".githooks") {
        print "changing core.hooksPath"; exit
      }
    }
  ' <<<"$COMMAND"
)

if [[ -n "$REASON" ]]; then
  echo "Refusing to bypass the git hooks (.githooks/): $REASON. Fix the failing check instead." >&2
  exit 2
fi
exit 0
