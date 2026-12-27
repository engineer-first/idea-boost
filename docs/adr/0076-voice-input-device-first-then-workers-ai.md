---
id: "0076"
date: "2026-12-28"
---

# ADR 0076: 声は端末の中で文字にできればそこで行い、できないブラウザだけ Workers AI の Whisper へ送る

## Context

マイ付箋の入力欄のマイクは、Chrome の端末内の音声認識だけを使い、音声を送らないと約束していた。そのため Safari・Firefox・スマホではマイクが出ず、Chrome でも初めて押すと認識データの取得を 17〜34 秒待たせていた（本番の計測）。

公開の読み上げ音声と合成音声の 65 本（7.6 分）で方式を比べた。日本語の文字の誤り率は次のとおり。実際のマイクと実際の利用者の声では測っていない。

| 方式 | 誤り率 | 話し終えてから文字が出るまで | 初回の取得 | 動く所 |
| - | - | - | - | - |
| Chrome の端末内の認識 | 8.7% | ほぼ 0 秒 | 約 60MB（ブラウザが持つ） | パソコンの Chrome |
| ブラウザ内の whisper-small | 15.6% | 0.7 秒 | 約 410MB | WebGPU のあるブラウザ |
| ブラウザ内の whisper-large-v3-turbo | 8.4% | 1.4 秒 | 約 560MB | 同上 |
| Workers AI の whisper-large-v3-turbo | 7.8% | 1.6 秒 | なし | マイクを使えるブラウザ |

制約：

- 完全に無料で動かす。新しい契約も、有料枠への切り替えもしない。
- Workers AI の無料枠は、アカウント全体で 1 日 10,000 neurons。既にある AI 機能が同じ枠を使い、2026 年 12 月の最大は 1 日 4,105 だった。
- 付箋は本人の言葉なので、言っていない内容を足さず、言い回しを変えない。

## Decision

- 端末の中に認識データがあれば、端末の中だけで文字にする。精度は Whisper の large と並び、待たずに文字が出て、音声を送らず、枠も使わない。
- それ以外のブラウザでは、Workers AI の Whisper large-v3-turbo へ送って文字にする。Chrome で認識データがまだ無いときも、待たせずにこちらで聞き、次のために裏で認識データを取る。
- モデルは OpenAI が公開し、多くの提供元が動かしている Whisper にする。提供元やモデルが変わっても、サーバーの 1 か所を直せば替えられるようにする。
- 送るのは声のある所だけにする。無音を送ると枠を使い、Whisper が話していない決まり文句を作る。
- 無料枠を超えないよう、送る前にサーバーで長さを数え、全員で 1 日 3,000 neurons（約 64 分）、1 人 10 分で止める。長さは申告ではなく、圧縮しない音のバイト数から数える。
- 音声と文字は保存せず、ログにも残さない。送るブラウザでは、初めて押したときに送ることを伝えてから始める。
- モデルへの指示には言葉を入れず、句読点の手本として記号だけを渡す。言葉を入れると、聞き取れない声のときに指示の言葉が話した文として出た。
- ルームのテーマや付箋の語は、ヒントとして渡さない。測ると効き目が小さく、送る情報だけが増える。

### 本ADRで決定しないこと

- 切る間の長さ・言いよどみとして取る語は決めない（[進行仕様](../product/sprint-flow.md)とコード）。
- マイ付箋の入力欄のほかに声の入力を広げるかは決めない。

## Consequences

- 良い影響：Safari・Firefox・スマホでも声で書ける。初めての Chrome でも待たない。
- 悪い影響：「音声を送らない」という約束は、端末の中で文字にできるブラウザだけのものになる。プライバシーとセキュリティのページに、送る場合と送らない場合を分けて書く。
- 悪い影響：2 つの方式で文字の出方が違う。端末の中では句読点が付かない。
- 中立：上限は声の分だけを数える。ほかの AI 機能が 7,000 neurons を超えて使った日は、合計が無料枠を超えうる。声だけでは防げない。
- 40 人が 1 日に 10 分ずつ使うような場では、上限に達する。端末の中で文字にできる人は続けられ、できない人はその日は使えない。
- 見直す条件：上限に達する日が続く、Chrome の端末内の認識が無くなる・有料になる、ブラウザ内で 100MB ほどで同じ精度のモデルが動く。

## Alternatives Considered

- ブラウザ内の Whisper：音声を送らず無料だが、使える精度のモデルは 1 人 560MB の取得が要り、教室の回線とスマホに重い。小さいモデルは誤りが約 2 倍になる。
- ブラウザ内の Cohere Transcribe 2.0 nano：誤り 9.1%、待ち 0.6 秒で Whisper の small より良い。約 370MB の取得が要り、動かす transformers.js が試験版だけなので選ばない。
- すべて Workers AI：句読点が付き、出方がそろう。無料枠を早く使い切り、Chrome でも 2 秒待つ。
- Groq の無料枠：同じ Whisper を速く動かせるが、新しい契約が要り、1 日 100 回までと少ない。
- Gemini API の無料枠：入力が製品の改善に使われるので選ばない。

## Related ADRs

- [ADR 0067](0067-browser-api-direct-to-api-worker.md)：声も、ブラウザから API の Worker へ直接届く。

## References

2026-12-28 に確認。方式と上限の数字は、オーナーの条件（完全無料・継続して手入れされるモデル）をもとに AI が決めた。

- [Workers AI の料金と無料枠](https://developers.cloudflare.com/workers-ai/platform/pricing/)（whisper-large-v3-turbo は音声 1 分で 46.63 neurons）
- [Workers AI のデータの扱い](https://developers.cloudflare.com/workers-ai/platform/data-usage/)
- [whisper-large-v3-turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/)、[OpenAI のモデルカード](https://huggingface.co/openai/whisper-large-v3-turbo)
- [Groq の上限](https://console.groq.com/docs/rate-limits)、[Gemini API の料金](https://ai.google.dev/gemini-api/docs/pricing)
- 音源：[FLEURS](https://huggingface.co/datasets/google/fleurs)（CC BY 4.0）、[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M)（Apache 2.0）で合成した声
- 音声入力を最初に入れた PR #1905
