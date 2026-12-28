"""build した Storybook を 127.0.0.1 で配信する（browser のテスト用）。

使い方: python3 scripts/serve-static.py <ディレクトリ> <ポート>

1 画面で約 360 本を読むので、`python3 -m http.server` をそのまま使わない。
- 既定の HTTP/1.0 は 1 本ごとに接続を張り直す。遅く、手元の Mac では一時ポートを使い切る（#2296）。
- `--protocol HTTP/1.1` だけだと、Linux では Nagle と遅延 ACK が重なって 1 本ごとに待ちが入り、
  HTTP/1.0 より遅くなる（CI で 1 画面 2.0 秒が 3.0 秒）。Nagle を切ると 1.3 秒になる。
"""

import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True


directory, port = sys.argv[1], int(sys.argv[2])
handler = functools.partial(Handler, directory=directory)
ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
