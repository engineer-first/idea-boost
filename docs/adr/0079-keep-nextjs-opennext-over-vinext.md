---
id: "0079"
date: "2027-01-02"
---

# ADR 0079: 画面の土台は Next.js と OpenNext のまま保ち、vinext へは移さない

## Context

画面を描くアプリの Worker は 14.3 MB あり、しばらく呼ばれていないと最初の応答が遅い。公開ページは [ADR 0073](0073-prerendered-public-pages-from-small-worker.md) で小さい Worker から返すようにしたが、ログインした後の画面には効かない。

Cloudflare の文書は、Next.js の API を Vite の上で作り直した vinext を、Workers で Next.js を動かす既定の方法として勧めている。今の画面のコードをほぼそのまま使えるので、試作を作り、同じコミットを同じ条件で交互に測った。

| 見た数字 | 今 | vinext |
| - | - | - |
| ビルド（型の検査は今の側だけが含む） | 31〜38 秒 | 8〜10 秒 |
| アプリの Worker（圧縮後） | 14.3 MB（3.2 MB） | 9.1 MB（2.3 MB） |
| 入れ直した直後の `/login` の応答の頭（7 回の中央値） | 997ms | 525ms |
| 温まった後の `/login` の応答の頭（30 回の中央値・9 割） | 102ms・187ms | 121ms・524ms |
| LP で最初に送る JS | 400 KB | 483 KB |
| `/login` で最初に送る JS | 314 KB | 435 KB |
| LP で押して効くまで（模擬した遅い 4G・CPU 4 倍、7 回の中央値） | 2,239ms | 2,992ms |
| `/login` で押して効くまで（同上） | 2,902ms | 3,381ms |
| LP の Lighthouse（スマホ、静的に返したとき） | FCP 1.3 秒 | FCP 1.3 秒 |
| 全体の量（LP、Lighthouse） | 706 KB | 827 KB |

ルームを作る・始める・ステップを切り替える・読み直すまでの時間は、手元で測って同じか少し速かった。2 人で通す E2E（3 回）と smoke は通り、Server Action・サービスバインディング・RoomDO への WebSocket・文言の切り替え・ログインの Cookie は動いた。

## Decision

画面の土台は、Next.js と OpenNext のまま保つ。

- 模擬したスマホの回線で、画面を押して効くようになるまでが、LP で約 0.75 秒、`/login` で約 0.5 秒遅くなる。初めて来た人と招待された人が最初に通る 2 つの画面なので、Worker が冷えているときの応答が速くなることと引き換えにしない。
- 冷えた状態の応答は速くなるが、温まった後は中央値も 9 割の値も vinext のほうが遅い。良くなるだけの変更ではない。
- 最初に送る JS が 2〜4 割増える。細かいファイルをまとめる設定で本数は今と揃ったが、量は減らなかった。増えた分は、vinext 本体（試算で約 4 割）、JS の中に入るフォントの定義、ほかの画面の部品の混入。本体の分は、こちらの設定では消せない。押して効くまでの遅れもこれが主な原因と推測しているが、量だけを変えた測定はしていない。

### 本ADRで決定しないこと

- 公開ページを返す場所は [ADR 0073](0073-prerendered-public-pages-from-small-worker.md) のまま変えない。
- ログインした後の画面を描く Worker を小さくする方法は決めない。

## Consequences

- 良い影響：今の画面・公開の手順・プレビュー環境・戻し方がそのまま使える。
- 悪い影響：Worker が冷えているときの最初の応答が、約 1 秒のまま残る（測ったのは `/login`。同じ Worker が描くログイン後の画面も同じと推測する）。ビルドも、型の検査を含めて 3〜4 倍の時間がかかる。
- 悪い影響：Cloudflare が勧める方法から外れたままになる。OpenNext の今後の予定は、文書に書かれていない。
- 中立の影響：公開の前から開いていたタブの動きは、どちらにも弱い所がある。今の作りは操作が断られて入力が残る。vinext は、試作では操作が通る代わりに画面を読み直した。公開の前に一度も操作していないタブで、読み直すまで操作が失敗し続けるという未解決の報告もある（試作で 1 回試した範囲では起きなかった）。
- 確かめていないこと：スマホの実機では測っていない。別のアプリの報告では、まとめる設定の効き方が模擬の回線と実機で逆になり、実機では OpenNext と互角だった。管理の Worker は束ねただけで、動かしていない。プレビュー環境、公開ページを描いておく手順、Storybook、全部の自動テストは試していない。開発サーバーは試作の設定では起動せず、原因を追っていない。キャッシュと認証の独立したレビューは、移さないと決めたので行っていない。
- 見直す条件：上の 2 つの画面で、押して効くまでが今と同じかそれより短くなったとき（vinext の更新か、実機での計測で分かったとき）。または、OpenNext が今の Next.js に追いつかなくなったとき。見直すときは、公開をまたいで開いていたタブの 2 つの問題（画面が読み直される・操作が失敗し続ける）が直っているかも確かめる。

## Alternatives Considered

- vinext へ移す：上の数字のとおり、移す条件（利用者から見た数字がどれも悪くならない）を満たさない。
- TanStack Start へ書き直す：机の上の比較だけで、測っていない。本体は安定版だが、今の画面が使う React Server Components への対応は実験の扱い。34 の画面・36 の Route Handler・26 の Server Action と、Next.js か next-intl を読み込む約 350 ファイルに手が入る。
- Vite と React Router へ書き直す：同じく机の上の比較だけ。React Server Components への対応は不安定版の扱いで、書き直す量も同じ。
- 今の Worker のコードを縮めて（minify）起動を速くする：大きさは 14.3 MB から 10.2 MB に減ったが、入れ直した直後の応答は 997ms から 963ms でほぼ変わらない。入れない。

## Related ADRs

- ADR 0073：公開ページを小さい Worker から返す判断は変えない。vinext に移しても、公開ページのサーバーの応答は速くならない。

## References

- 判断の出どころ：2027-01-01 にオーナーが、土台を変えてもよいとし、移す条件（利用者から見た数字がどれも悪くならず、1 つ以上ははっきり良くなる）を決めた。測って条件を満たさないと判断したのは AI。
- 計測日：2027-01-01〜02。vinext 1.4.9・Vite 8.4.6・Next.js 16.5.3・OpenNext 1.21.2。応答と押して効くまでは、データをつながない試し用の Worker を Cloudflare に置いて測り、測った後に消した。
- [Cloudflare の文書：Next.js](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)（既定の方法として勧める記述と、ベータと書く記述の両方がある）、[vinext 1.0 の発表](https://blog.cloudflare.com/vinext-nextjs-on-vite/)、[OpenNext からの移行手順](https://github.com/cloudflare/vinext/blob/main/docs/getting-started/migrating-from-opennext.mdx)。2027-01-01 確認。
- vinext の既知の問題：[JS のファイル数と量](https://github.com/cloudflare/vinext/issues/5607)、[公開をまたぐ Server Action の読み直し](https://github.com/cloudflare/vinext/issues/5593)、[公開をまたぐタブで Server Action が動かない](https://github.com/cloudflare/vinext/issues/3604)。
- [TanStack Start の Server Components](https://github.com/TanStack/router/blob/main/docs/start/framework/react/guide/server-components.md)、[React Router の Server Components](https://github.com/remix-run/react-router/blob/main/docs/how-to/react-server-components.md)。2027-01-02 確認。
- 押して効くまでの測り方：Playwright の Chromium で iPhone 13 の画面にし、通信を下り 1.6 Mbps・上り 0.75 Mbps・遅延 150ms、CPU を 4 倍遅くして開く。ページの中のリンクかボタンのどれかに React がつながった時刻を取り、2 つの作りを交互に 7 回ずつ測った。LP は描いた HTML を静的に返し、`/login` は Worker に描かせた。
- 応答の頭の測り方：curl で、TLS の接続が終わってから最初の 1 バイトが届くまで。冷えた状態は、Worker を入れ直して約 4 秒後の最初の要求を 7 回。温まった状態は、2 つの作りへ交互に 45 回送った後ろの 30 回。
- 最初に送る JS は、ブラウザが読んだ `.js` ファイルの圧縮後の合計。`perf:load` の JS の量は `import()` で読んだ分を数えず、vinext では少なく出るので使わなかった。
- Lighthouse と画面の流れの測り方：[操作の重さを測る](../development/performance.md)。
