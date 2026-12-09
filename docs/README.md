# ドキュメント

プロダクト要求の正本は[PRD](prd.md)。Wikiは更新しない。詳細仕様はPRDから参照し、読む目的と更新する場所を揃える。

## 知りたいことから探す

| 知りたいこと                               | 読む資料                                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 何を作るか・誰のためか                     | [PRD](prd.md)                                                                                                                           |
| ステップ・操作・成果の振る舞い             | [進行仕様](product/sprint-flow.md)                                                                                                      |
| キャンバス操作の方針を3分で読む            | [操作概要](product/canvas-interactions.md) → [実装用詳細](product/canvas-interactions/details.md)                                       |
| FigJam / Miroの画像・GIFで操作を比較したい | [参考ギャラリー](product/canvas-interactions/reference-gallery.md)                                                                      |
| 画面の色・文字・角丸・影をどうするか       | [DESIGN.md](../DESIGN.md)                                                                                                               |
| 画面や文書で何をどう呼ぶか                 | [用語集](glossary.md)                                                                                                                   |
| コードをどこに置くか                       | [開発規約](development/conventions.md)                                                                                                  |
| 何をどう検証するか                         | [テスト方針](development/testing.md)、[ローカル検証](development/local-verification.md)、[操作の重さを測る](development/performance.md) |
| 本番の閲覧権限を付けたい                   | [認証と権限付与](operations/access.md)                                                                                                  |
| PRの変更版をローカル起動なしで試したい     | [PR Preview](operations/preview.md)                                                                                                     |
| 流入元・利用の計測を有効にしたい           | [利用分析](operations/analytics.md)                                                                                                     |
| 本番を公開・復旧したい                     | [リリース運用](operations/release.md)                                                                                                   |
| 企業ごとの専用環境を立てたい               | [専用環境](operations/dedicated-environment.md)                                                                                         |
| Discord への通知を設定したい               | [Discord への通知](operations/discord-notify.md)                                                                                        |
| 解説ページに YouTube の動画を足したい      | [解説ページの動画](operations/guide-videos.md)                                                                                          |
| データを置く地域（配置ヒント）を知りたい   | [データの置き場所](operations/data-location.md)                                                                                         |
| 退会・ゲストの削除で何が消えるか知りたい   | [退会とゲストの自動削除](operations/account-deletion.md)                                                                                |
| 成果・意見の保存や削除を確認したい         | [共有成果](operations/shared-outcomes.md)、[意見](operations/feedback.md)                                                               |
| 専用環境で入室・保存期間・接続元を絞りたい | [入室・保存期間・接続元の設定](operations/access-controls.md)                                                                           |
| 現在の構成とデータ責務を知りたい           | [構成概要](architecture/overview.md)                                                                                                    |
| なぜこの設計を選んだか                     | [ADR](adr/README.md)                                                                                                                    |
| Issue・チームの仕事を進めたい              | [Issue運用](team/issues.md)、[Issue記述ルール](team/issue-writing.md)、[ホワイトボード](team/whiteboard.md)                             |
| エージェントのループで開発を進めたい       | [ループ開発](loop/README.md)、[完成台帳](loop/completion.json)                                                                          |
| CodeRabbitのレビューを進めたい             | [レビュー運用](team/code-review.md)                                                                                                     |
| 指示・skill・hookを保守したい              | [エージェント指示の保守](development/agent-maintenance.md)                                                                              |
| 開発サーバーの期限と常駐を選びたい         | [開発サーバーの起動と停止](development/dev-server-lifecycle.md)                                                                         |
| 図や操作デモで理解したい                   | [公開HTMLの目次](site/index.html) / [GitHub Pages](https://engineer-first.github.io/idea-boost/)                                        |
| 当時の検討を辿りたい                       | [過去資料](archive/README.md)                                                                                                           |

LPの画面イメージの更新は[HTML/CSSモックの更新](development/landing-mock.md)を参照。

ルーム作成の受付・回復・移行・GCは[運用仕様](operations/room-creation.md)を参照。

## 作る・統合する・残す基準

- 新しい文書は、既存文書では答えられない問いがあるときに作る。先に読者・問い・更新する契機を決める。
- 同じ目的で読み、同じ変更で更新する内容は統合する。同じルールを複数の正本にしない。仕様と手順のように用途が違うものは分けて参照する。
- 現行の要求・規約・手順は更新する。重要な設計判断はADR、比較全文・旧構成・一度限りの移行記録はarchiveへ残す。
- 空の文書や、統合後に固有の内容がなくなった文書は削除する。未採用案や外部参照のある画像は、行き先・用途を確認せず削除しない。
- 作業と進捗はGitHub Issue / Project、スプリント割当てはMilestone、公開実績はGitHub Releasesで管理する。
- 公開HTMLは図とデモを持ち、正本のMarkdownへ案内する。既存URLを保ち、現行の解説か過去資料かを明示する。制作ルールは[site/README.md](site/README.md)。

文書を移すPRでは、リンク・アンカー・AGENTS・skill・コード内の参照も更新する。要件を削らず統合し、矛盾は実装・テスト・決定記録と照合する。

## PRD と進行仕様に載せる・載せない基準

PRD と進行仕様は、人が読んで仕様をつかむための文書にする。書き足す前に、その一文を読む人と答える問いで行き先を選ぶ。

| 文書                                                                                                                            | 載せる                                                                                                                  | 載せない（行き先）                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [PRD](prd.md)                                                                                                                   | 誰の何のためか、解決したいこと、Goal / Non-Goal、何ができるか（機能と、その機能が守る約束を数行で）、差別化、パッケージ | 画面の配置・文言・秒数や文字数などの細かな振る舞い（→進行仕様）。下の行の文書に載せる内容                                                                                                     |
| [進行仕様](product/sprint-flow.md)・[キャンバス操作仕様](product/canvas-interactions.md)                                        | 利用者から見える振る舞い：ステップ・時間・ガイド・操作可否・表示・保存と再訪・意見の入力                                | 関数名・配信の仕組み・データの持ち方（→[実装用詳細](product/canvas-interactions/details.md)・[構成概要](architecture/overview.md)）。受付・回復・期限の内部値・GC・権限付与（→`operations/`） |
| [実装用詳細](product/canvas-interactions/details.md)・[構成概要](architecture/overview.md)・`operations/`・[ADR](adr/README.md) | 実装の仕組み、データの持ち方、時間の内部値、運用の手順、選んだ理由と代償                                                | —                                                                                                                                                                                             |

- 迷ったら「利用者が画面で気づくか」で分ける。気づくなら進行仕様、気づかないなら実装用文書・運用仕様。なぜその形にしたかは ADR に書き、仕様文書からはリンクする。
- PRD から外す内容は要件を削らずに行き先へ移し、PRD には1〜2行の要約と行き先へのリンクを残す。同じ内容が行き先にあれば、PRD 側はリンクに替える。
