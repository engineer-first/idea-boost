# 解説ページの動画

解説の一覧（/guides）と各解説ページには、運営チームの YouTube チャンネル（[@girigakusei](https://www.youtube.com/@girigakusei)）の動画だけを載せる。一覧は [team-videos.ts](../../features/landing/logic/team-videos.ts) の 1 か所にまとめている。

**動画を足すとき**：`yt-dlp --skip-download -j https://www.youtube.com/shorts/<ID>`（ログイン・API キーは要らない）で題・説明・`timestamp`・`duration` を取り、`TEAM_VIDEOS` に 1 件足して、題材の合う解説の `GUIDE_VIDEOS` に ID を足す。説明はクレジット・ハッシュタグ・外部リンクの前までを写し、人の名前は写さない。英語版の解説にも同じ対応で載り、英語のページでは題を訳さず「Japanese audio」を添える。構造化データ（VideoObject）と llms.txt は同じ一覧から作られる。押された回数は[利用分析](analytics.md)の `video_clicked` で見る。
