# 検索流入の分析（2026-12-15）

ideaboost.dev への検索・AI からの流入を増やすために、どこに表示があってクリックが少ないか、どこから来た人が作成まで進むかを読んだ記録。数字は集計だけを載せる（チームの端末と確認用のアクセスは除く）。

## 読んだ数字

| 出どころ | 期間 | 要点 |
| - | - | - |
| Search Console | 2026-11-17〜2026-12-12（データは 12/12 まで） | 表示 676・クリック 32。クリックのほぼすべてが指名検索（「idea boost」「ideaboost」）で、`/` に 21。解説ページへのクリックは合計 8 |
| PostHog | 2026-12-01〜2026-12-15 | 訪問 130 人・作成 21 人・完了 2 人。流入元は直接 63・検索 25・SNS 19・招待 6 など。AI からの訪問は 0 |
| Bing | 〜2026-12-13 | 索引 2 ページのまま。表示のある語は 3 語（各 1〜2 回） |
| AI クローラー | 2026-12-15 | GPTBot・OAI-SearchBot・ClaudeBot・PerplexityBot・Google-Extended・bingbot がすべて 200。llms.txt 151 行・sitemap 54 URL（解説 46 と LP・一覧・about・security・terms。抜けは無い） |

## 表示があってクリックが少ないページ

| ページ | 平均順位 | 表示 | クリック | 主な検索語 |
| - | - | - | - | - |
| /en/guides/online-brainstorming-tools | 40.1 | 81 | 0 | brainstorming website・online brainstorming free・virtual brainstorming tools |
| /guides/brainstorming | 56.2 | 68 | 0 | ブレインストーミング・ブレインストーミング やり方・ブレスト やり方 |
| /en/guides/how-might-we | 54.1 | 47 | 0 | how might we |
| /guides/design-sprint | 84.1 | 45 | 1 | デザインスプリント・design sprint |
| /guides/crazy-8s | 9.1 | 34 | 1 | crazy 8s・クレイジー8 |
| /en/guides/how-might-we-examples | 24.9 | 30 | 1 | how might we examples |
| /guides/how-might-we | 10.4 | 19 | 0 | — |

- 1 ページ目（10 位以内）にあるのは /guides/crazy-8s と /guides/how-might-we、/guides/brainstorming-rules（9.6 位・表示 9）だけ。ほかは 20〜90 位で、題と説明文を直しても表示されにくい。
- 「デザインスプリント」では /guides/design-sprint・/guides/design-sprint-hackathon・/guides/design-sprint-ai の 3 ページが 93〜97 位で分かれて出ている（表示 49）。
- 「ブレインストーミング」では、主に狙う /guides/brainstorming（74 位）より /guides/brainstorming-rules（4.3 位、表示 3）のほうが上に出ている。

## どこから来た人が作成まで進むか

| 流入元 | 訪問 | 作成 |
| - | - | - |
| 直接（うち `/login` に直接来た人 9 人中 7 人が作成） | 63 | 14 |
| 招待 | 6 | 3 |
| UTM 付きの紹介 | 16 | 3 |
| SNS | 19 | 1 |
| 検索 | 25 | 0 |

- 検索から来た 25 人の着地は、`/` が 9 人、解説ページが 13 人ほど。作成まで進んだ人はいない。
- 期間中に解説ページを開いた人は 16 人。解説ページからアプリへ進むボタン（`cta_clicked`、`page: guide`）は 0 回だった。解説ページの始めるボタンは本文・よくある質問の後の末尾に 1 つだけある。
- LP では上の帯の始めるボタン（`header`）が最も押されている（6 回・5 人。次がヒーローの 3 回）。

## 直す候補（効きそうで小さい順）

1. **解説ページと一覧の上の帯に、LP と同じ始めるボタンを置く。** 検索から来た人が末尾まで読まずに離れても、読み始める前から始められる。LP で最も押されている位置と同じ。新しい文言は足さない。→ 本 PR で対応。効いたかは `cta_clicked` の `cta: guide-header` と、検索流入の作成数で見る。
2. 1 ページ目にある /guides/crazy-8s・/guides/how-might-we・/guides/brainstorming-rules の題と説明文を、出ている検索語（「クレイジー8」「crazy 8s」など）に寄せる。表示が少ない（各 9〜34）ので、2 週間ほど表示を貯めてから判断する。
3. 「デザインスプリント」で 3 ページが分かれている件。派生の 2 ページの題・見出しから「デザインスプリント」を主語にしない形へ寄せ、/guides/design-sprint に集める。順位が 90 位台なので、効くまでに時間がかかる。
4. Bing の索引が 2 ページのまま。IndexNow と sitemap は送信済みなので、外からのリンク（外部の記事・一覧への掲載）が要る。コードでは直せない。

## 読めなかった数字・確かめていない所

- Search Console は 12/12 までしか入っていない（2〜3 日遅れ）。
- AI の回答に名前が出るか（AEO の質問）は今回は測っていない。
- 検索流入の数（25 人）が小さいため、作成率の差は傾向としてだけ読む。
