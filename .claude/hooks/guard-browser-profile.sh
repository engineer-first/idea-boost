#!/usr/bin/env bash
# Orca 内蔵ブラウザで Cookie・ストレージを消すときは、使い捨てのプロファイルのタブを --page で名指しさせる。
# --page が無いと今のタブに効き、それが Default（オーナーがほかのサイトにログインしているブラウザ）だとログインが消える。
# heredoc の本文と引用符の中（commit メッセージや PR の本文）は見ない。
set -uo pipefail

COMMAND=$(jq -r '.tool_input.command // empty')
[[ "$COMMAND" == *orca* ]] || exit 0

BLOCKED=$(
  perl -0777 -ne '
    sub inner {    # $( の直後から対応する ) までを返し、位置を進める（中の引用符と入れ子を飛ばす）
      my ($s, $i) = @_; my $d = 1; my $st = $$i;
      while ($$i < length $s) {
        my $c = substr($s, $$i, 1);
        if ($c eq "\\") { $$i += 2; next }
        if ($c eq "\x27") { my $e = index($s, "\x27", $$i + 1); $$i = $e < 0 ? length $s : $e + 1; next }
        if ($c eq "\"") { $$i++; while ($$i < length $s && substr($s, $$i, 1) ne "\"") { $$i += substr($s, $$i, 1) eq "\\" ? 2 : 1 } $$i++; next }
        $d++ if $c eq "("; $d-- if $c eq ")";
        if ($d == 0) { $$i++; return substr($s, $st, $$i - 1 - $st) }
        $$i++;
      }
      return substr($s, $st);
    }
    sub unquote {
      my ($s) = @_; my ($out, @cmds) = (""); my $i = 0;
      while ($i < length $s) {
        my $c = substr($s, $i, 1);
        if ($c eq "\x27") { my $e = index($s, "\x27", $i + 1); $i = $e < 0 ? length $s : $e + 1; $out .= "Q"; next }
        if ($c eq "\"") {
          $i++;
          while ($i < length $s && substr($s, $i, 1) ne "\"") {
            if (substr($s, $i, 1) eq "\\") { $i += 2; next }
            if (substr($s, $i, 2) eq "\$(") { $i += 2; push @cmds, unquote(inner($s, \$i)); next }
            if (substr($s, $i, 1) eq "`") { my $e = index($s, "`", $i + 1); $e = length $s if $e < 0; push @cmds, unquote(substr($s, $i + 1, $e - $i - 1)); $i = $e + 1; next }
            $i++;
          }
          $i++; $out .= "Q"; next;
        }
        if ($c eq "\\") { $out .= substr($s, $i, 2); $i += 2; next }    # 引用符の外のエスケープ
        if ($c eq "#" && ($i == 0 || substr($s, $i - 1, 1) =~ /[\s;&|()]/)) {  # コメントは行末まで
          my $e = index($s, "\n", $i); $i = $e < 0 ? length $s : $e; next;
        }
        $out .= $c; $i++;
      }
      return join("\n", $out, @cmds);
    }
    s/<<-?\s*([\x27"]?)(\w+)\1([^\n]*)\n.*?\n\s*\2[ \t]*(?:\n|$)/$3\n/gs; # heredoc の本文（開始行の残りは見る）
    s/\\\n/ /g;                                                          # 行の継ぎ
    # 引用符の中を Q に置き換え、コメントを消す。二重引用符の中の $( ) とバッククォートはコマンドなので、末尾の行に足して見る
    $_ = unquote($_);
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
