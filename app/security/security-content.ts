// /security に載せる固定の内容。事実は実装（workers/・lib/・contracts/）と、
// 下の SOURCES に挙げた外部の公開情報だけに基づいて書く。推測は書かない。
// まだ出ていない機能は status: "planned" にし、出たらここを書き換える。

/** このページを最後に見直した日。本文の「更新日」とサイトマップの更新日に使う。 */
export const SECURITY_UPDATED_AT = "2027-01-01";

export type Source = { id: string; label: string; url: string };

/** 外部の事実の出典。本文からは id で参照する。 */
export const SOURCES = {
  ismap: {
    id: "ismap",
    label:
      "Cloudflare「ISMAP登録を成功裏に完了」プレスリリース（2026年1月14日）",
    url: "https://www.cloudflare.com/ja-jp/press/press-releases/2026/cloudflare-successfully-completes-ismap-registration-to-support-japans/",
  },
  trustHub: {
    id: "trust-hub",
    label: "Cloudflare Trust Hub（ISO 27001・SOC 2 Type II など）",
    url: "https://www.cloudflare.com/trust-hub/",
  },
  workersAi: {
    id: "workers-ai",
    label: "Cloudflare Workers AI のデータの使い方",
    url: "https://developers.cloudflare.com/workers-ai/platform/data-usage/",
  },
  d1Location: {
    id: "d1-location",
    label: "Cloudflare D1 の保存場所",
    url: "https://developers.cloudflare.com/d1/configuration/data-location/",
  },
  doLocation: {
    id: "do-location",
    label: "Cloudflare Durable Objects の保存場所",
    url: "https://developers.cloudflare.com/durable-objects/reference/data-location/",
  },
  d1Security: {
    id: "d1-security",
    label: "Cloudflare D1 のデータの安全性（保存時の暗号化）",
    url: "https://developers.cloudflare.com/d1/reference/data-security/",
  },
  doSecurity: {
    id: "do-security",
    label: "Cloudflare Durable Objects のデータの安全性（保存時の暗号化）",
    url: "https://developers.cloudflare.com/durable-objects/reference/data-security/",
  },
  d1TimeTravel: {
    id: "d1-time-travel",
    label: "Cloudflare D1 Time Travel（過去の時点への復元）",
    url: "https://developers.cloudflare.com/d1/reference/time-travel/",
  },
  doRecovery: {
    id: "do-recovery",
    label: "Cloudflare Durable Objects の SQLite の時点復元（PITR）",
    url: "https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/",
  },
  workersLogs: {
    id: "workers-logs",
    label: "Cloudflare Workers Logs",
    url: "https://developers.cloudflare.com/workers/observability/logs/workers-logs/",
  },
  posthog: {
    id: "posthog",
    label: "PostHog のセキュリティ（保存先と SOC 2）",
    url: "https://posthog.com/handbook/company/security",
  },
  ipa: {
    id: "ipa",
    label:
      "IPA「中小企業のためのクラウドサービス安全利用の手引き」（2026.6 Version 2.3）",
    url: "https://www.ipa.go.jp/security/guide/sme/ug65p90000019cbk-att/sme_guideline_v4.0_app_7.pdf",
  },
} as const satisfies Record<string, Source>;

export type SourceKey = keyof typeof SOURCES;

/**
 * サーバーから AI（Cloudflare の Workers AI）へ送る場面の全部。ページの一覧と数・FAQ はここから出す。
 * source は AI を呼ぶファイル。新しいファイルを載せていないと security-content.spec.ts が落ちる。
 * 同じファイルの中で場面や送る物が増えたときは落ちないので、手で直す。
 */
export const AI_USES: readonly {
  source: string;
  when: string;
  sends: string;
}[] = [
  {
    source: "workers/room/auto-grouping.ts",
    when: "グループ化のステップ（課題の1-3と、問いのグループ化）に入ったとき",
    sends:
      "そのステップで共有した付箋の本文を送り、似た付箋のグループを作ります。「AI でグループ分け」を押してすぐ並べられるよう、押さなくても先に作っておきます。付箋が増えたときは、増えた付箋と、先に作ったグループの名前を送ります。分け方を変えたときは、その分け方で作るために送ります。",
  },
  {
    source: "workers/room/auto-grouping.ts",
    when: "フリーボードで「AI でグループ分け」を押したとき",
    sends:
      "手で作ったグループに入っていない共有の付箋の本文を送ります。付箋が増えたときと分け方を変えたときは、上と同じです。",
  },
  {
    source: "workers/room/near-note-search.ts",
    when: "盤面で付箋を探し、打った言葉の入った付箋が1枚も無いとき",
    sends:
      "打った言葉と、今の盤面に共有した付箋の本文を送り、意味の近い付箋を選びます（ルームで1日60回まで）。打った言葉と結果は保存せず、結果は探した本人にだけ見せます。",
  },
  {
    source: "workers/room/writing-interview.ts",
    when: "参加者が1人のルームで、個人で書くステップの付箋を3枚書いたとき",
    sends:
      "共有する前の付箋も含めて、本人がそのフェーズで書いた付箋の本文と、ルームのテーマ、先に決めた課題・問いを送り、書く物を引き出す聞き方を3つ作ります。ボタンを押さなくても、ステップごとに1回送ります。",
  },
  {
    source: "workers/room/word-swaps.ts",
    when: "問いを書くステップで、参加者が「言葉をつまむ」を開いたとき",
    sends:
      "決めた課題の文を送り、文の中の「いつ・だれ・何」を入れ替える言葉を作ります（失敗したときのやり直しを含めて、ルームで12回まで）。同じ課題では、できた言葉を使い回して送り直しません。",
  },
  {
    source: "workers/room/recipe-consult.ts",
    when: "ルームを始める前に「AI に相談」で場面を書いて送ったとき",
    sends:
      "書いた場面の文と、流れの見本の一覧を送ります（ルームで2回まで）。書いた場面の文と返った案は、ルームの参加者全員に見えます。",
  },
  {
    source: "workers/room/outcome-reflection.ts",
    when: "完了したルームで、参加者が調査の手順や依頼文を作るボタンを押したとき",
    sends:
      "決定内容、完了時に保存した場面の共有付箋の本文、調査の前提としてチームが入力した回答を送ります。依頼文では、作る物の名前と、先に作った調査の手順も送ります。",
  },
  {
    source: "workers/room/stitch-prompt.ts",
    when: "成果から続けたフリーボードの依頼文の雛形で、「AI に例を出してもらう」を押したとき",
    sends: "決めた課題・問い・アイデアを送ります（ルームで1回）。",
  },
  {
    source: "workers/voice-input-model.ts",
    when: "マイクを押して話した声を端末の中で文字にしないとき",
    sends: "話している部分の音声を送ります。音声は保存しません。",
  },
];

/** ページ冒頭の要点。画面と構造化データ（FAQPage）で同じ文を使う。 */
export const SECURITY_FAQ: readonly { question: string; answer: string }[] = [
  {
    question: "Idea Boost のデータはどこに保存されますか？",
    answer:
      "Cloudflare, Inc.（米国）のサービス（Durable Objects と D1）に保存します。新しく作るルームは日本に近いアジア太平洋の北東に置くよう Cloudflare に希望を渡していますが、これは保証ではなく、日本国内だけに保存することは今は保証できません。",
  },
  {
    question: "入力した内容は AI の学習に使われますか？",
    answer: `使われません。AI は次の${AI_USES.length}つのときだけ、Cloudflare の Workers AI で使います：${AI_USES.map((use, index) => `${index + 1}. ${use.when}`).join("／")}。1人のルームで書いたときは、共有する前の付箋の本文も送ります。Cloudflare は Workers AI で処理した入力と出力を AI の学習に使わないと公開しています。名前やアカウント ID は AI に送りません。成果画面の「ほかの AI で形にする」で ChatGPT などの外部の AI を開く機能は、利用者のブラウザから決定内容・共有付箋の文・補足の条件を入れた依頼文を渡すだけで、Idea Boost のサーバーからは送りません。開いた先では、その AI のサービスの規約に従います。参加者が自分でつないだ AI には、頼まれた内容を Idea Boost のサーバーから渡します。その AI のサービスが学習に使うかは、つないだ人の契約と設定によります。`,
  },
  {
    question: "運営者はルームの内容を見られますか？",
    answer:
      "見られます。サービス改善のため、権限を持つ運営者が、保存期間内の全ルームの共有成果（決定内容・共有付箋・配置など）を閲覧することがあります。共有していないメモ、個人別の投票先、成果画面で参加者が書く「次の一歩」（担当・仮説・前提マップ・プレモーテム・ミニ実験・ストーリーボード・テストカード・学びカード）は、この閲覧機能の対象外です。機密情報は書かないでください。",
  },
  {
    question: "データはいつ消えますか？",
    answer:
      "作業中のルームの中身は、全員の退出・解散、または24時間だれも接続しないと削除します。共有成果と、成果画面で書いた「次の一歩」は最長180日、意見は30日で自動で削除します（Cloudflare の復元の仕組みには、削除後も最長30日残ります）。ログインの情報（名前・メールアドレス）は、本人がメニューの「アカウントを削除」で削除するまで保存します。ゲストは最後に使ってから8日で自動で削除します。ルームを指定した即時削除は問い合わせ窓口で受け付けます。企業ごとの専用環境では、共有成果の保存期間を短く（0日・30日・90日）できます。",
  },
  {
    question: "社内の人だけで使えますか？",
    answer:
      "企業ごとの専用環境なら使えます。専用環境の設定で、指定したドメインの Google Workspace のアカウントだけがログインでき、ゲストを使えなくできます。社内のネットワーク（IP アドレス）からだけ使えるようにもできます。共用の環境（ideaboost.dev）では、招待コードか招待 URL を知っている人がログインすれば参加できます。SSO（SAML など）はまだありません。",
  },
];

/** 企業向けの選択肢の状態。出たら status を書き換える。 */
export type OptionStatus =
  | "available"
  | "dedicated"
  | "consult"
  | "planned"
  | "unsupported"
  | "unavailable";

export const OPTION_STATUS_LABEL: Record<OptionStatus, string> = {
  available: "対応済み",
  dedicated: "対応済み（専用環境の設定）",
  consult: "個別に相談",
  planned: "対応予定",
  unsupported: "未対応",
  unavailable: "対応できない",
};

export const ENTERPRISE_OPTIONS: readonly {
  title: string;
  status: OptionStatus;
  detail: string;
}[] = [
  {
    title: "専用環境で、運営者が成果を読まない設定",
    status: "dedicated",
    detail:
      "専用環境の設定（OPERATOR_OUTCOME_ACCESS）で、共有成果と進行の記録の本文を運営者向けに保存せず、運営者の閲覧機能も止めます。参加者本人の見返しは残ります。環境を置く Cloudflare アカウントの管理者は、仕組みを書き換えれば読めるため、「だれも読めない」ではなく「運営者向けの保存と閲覧の機能が無い」状態です。共用の環境（ideaboost.dev）は、上の「運営者が見られる範囲」のとおりです。",
  },
  {
    title: "専用環境で、AI を使わない設定",
    status: "dedicated",
    detail:
      "専用環境の設定（AI_FEATURES）で、開始待ち・整理のステップ・成果画面・過去の成果に AI のボタンを出さず、サーバーからも AI を呼びません。共用の環境で AI を使うのは、上の「AI の使い方」に挙げた場面だけです。参加者が自分の AI をつなぐ機能は別の設定（MCP_RESOURCE）で、設定しなければ使えません。",
  },
  {
    title: "声で書く（マイク）は音声を保存せず、専用環境で止められる",
    status: "dedicated",
    detail:
      "マイ付箋の入力欄のマイクは、押してからもう一度押すか、声がしないまま10秒たつか、60秒たつまでの間だけ使います。端末の中で文字にできるブラウザ（言語のデータを持つパソコンの Chrome）では、端末の中で文字にします。それ以外のブラウザでは、話している部分の音声を Cloudflare の Workers AI へ送って文字にします。端末の中で文字にできるブラウザでも、言語のデータがあるとすぐに確かめられないときや、データがそろった直後は、同じように送ることがあります。どのブラウザでも、そのブラウザで初めて送る前に必ず伝えます。音声と文字は保存せず、ログにも残しません。専用環境の設定で、マイクを出さない（VOICE_INPUT）ことも、音声を送らず端末の中だけで文字にする（AI_FEATURES）こともできます。",
  },
  {
    title: "専用環境で、社内のメールアドレスのドメインだけ参加できる設定",
    status: "dedicated",
    detail:
      "専用環境の設定（ALLOWED_EMAIL_DOMAINS）で、指定したドメインの Google Workspace のアカウントだけがログインでき、ゲストは使えなくなります。会社のメールで作った個人の Google アカウントは入れません。",
  },
  {
    title: "専用環境で、招待コードに期限を付ける設定",
    status: "dedicated",
    detail:
      "専用環境の設定（INVITE_CODE_MAX_AGE_HOURS）で、ルームを作ってから決めた時間を過ぎた招待コードと招待 URL では、新しく入れなくします。すでに参加している人は入り直せます。設定しなければ期限はありません。",
  },
  {
    title: "専用環境で、共有成果の保存期間を選ぶ設定",
    status: "dedicated",
    detail:
      "専用環境の設定（OUTCOME_RETENTION_DAYS）で、共有成果・進行の記録・完了したルームを残す日数を0日・30日・90日・180日から選べます。0日は、最後の利用または完了から24時間で消します。変えた後に計算する期限から効き、すでに完了したルームの期限は変わりません。",
  },
  {
    title:
      "専用環境で、社内のネットワークからだけ使える設定（IP アドレスの制限）",
    status: "dedicated",
    detail:
      "専用環境の設定（IP_ALLOWLIST）で、指定した IP アドレスの範囲の外からは、画面・API・リアルタイムの同期をすべて止めます。画面の部品（JavaScript・CSS・画像）は利用者のデータを含まず、Cloudflare の設定を足さない限り止まりません。VPN を使わずに社外から入る人は使えなくなります。",
  },
  {
    title: "入室の締め切り",
    status: "available",
    detail:
      "ルームの参加者なら誰でも、招待の画面から「入室を締め切る」を入れられます。招待コードや URL を知っていても新しい人は入れなくなり、いま参加している人は入り直せます。共用の環境でも使えます。",
  },
  {
    title: "削除の記録と、ルームを指定した即時削除",
    status: "available",
    detail:
      "共有成果・進行の記録・完了したルームを消すと、どのルームの・何を・いつ・なぜ（保存期間か、依頼による即時削除か）消したかを記録します。本文と参加者は記録しません。運営者は、管理の資格を持つ人だけが、ルームを指定して進行中のものも含めてすぐに消せます（画面のボタンはまだ無く、依頼は問い合わせ窓口で受け付けます）。",
  },
  {
    title: "入室の承認（参加者が新しい人を承認してから入れる）",
    status: "unsupported",
    detail:
      "まだありません。代わりに、招待コードの期限（専用環境）と入室の締め切りで、新しく入れる人を絞れます。",
  },
  {
    title: "企業ごとの専用環境",
    status: "consult",
    detail:
      "同じ仕組みを、ほかの利用者と分けた別の環境（1社に1つ）に立てられます。データも運営者の閲覧の権限も環境ごとに分かれ、利用規約などの運営者名と窓口も導入企業のものに差し替えられます。立て方の手順はありますが、環境ごとに用意が要るため、問い合わせ窓口でご相談ください。",
  },
  {
    title: "企業の Cloudflare アカウントに設置",
    status: "consult",
    detail:
      "専用環境は、企業が契約する Cloudflare アカウントに立てる手順です。データは企業のアカウントの中に保存され、Cloudflare の機能（アクセスの制御や記録など）も企業が自分で設定できます。問い合わせ窓口でご相談ください。",
  },
  {
    title: "アカウントの削除とデータの削除",
    status: "available",
    detail:
      "利用者が自分で、アカウントと結び付いたデータ（名前・メールアドレス・見返しの権利・権限など）を削除できます。ほかの端末のログインも使えなくなります。共有した付箋の本文は、名前を付けずにほかの参加者の成果として期限まで残ります。",
  },
  {
    title: "運営者の閲覧の記録（監査ログ）",
    status: "available",
    detail:
      "運営者が共有成果・進行の記録・意見を閲覧したときと、画面から閲覧の権限を付け外ししたときに、だれが・いつ・どのルーム（または対象者と権限）かを記録し、1年残します。本文や検索語は記録しません。記録できないときは閲覧させません。コマンドから直接権限を変えた操作は、この記録ではなく Cloudflare の監査ログで追います。",
  },
  {
    title: "日本に近い地域への保存の希望",
    status: "available",
    detail:
      "新しく作るルームと参加状況（Durable Objects）は、アジア太平洋の北東（apac-ne）に置くよう Cloudflare に配置のヒントを渡しています。ヒントは Cloudflare の努力目標で保証ではなく、ヒントを入れる前に作られたものは元の場所のままです。ideaboost.dev のロビー（D1）は地域を指定せずに作りました。専用環境の D1 は、作るときにアジア太平洋（apac）を指定します。",
  },
  {
    title: "日本国内だけに保存することの保証",
    status: "unavailable",
    detail:
      "Cloudflare の Durable Objects と D1 で保存場所を保証できる指定は、EU・米国・FedRAMP だけで、日本の指定はありません。",
  },
  {
    title: "SSO（SAML・社内の ID 基盤でのログイン）",
    status: "unavailable",
    detail:
      "今は Google ログインと、名前だけのゲストに対応しています。SSO と、企業ごとの管理者の画面はまだありません。",
  },
  {
    title: "Cloudflare 以外（自社のサーバー・ほかのクラウド）への設置",
    status: "unavailable",
    detail:
      "ルームの仕組みが Cloudflare の Durable Objects に依存しているため、今は対応できません。",
  },
];

/** 外部に委託している事業者（サブプロセッサ）。 */
export const SUBPROCESSORS: readonly {
  name: string;
  country: string;
  purpose: string;
  data: string;
  location: string;
}[] = [
  {
    name: "Cloudflare, Inc.",
    country: "米国",
    purpose:
      "サービスの実行（Workers）、データの保存（Durable Objects・D1）、AI の処理（Workers AI）、エラーとアクセスの記録（Workers Logs）",
    data: "ログインの情報、ルームの内容、共有成果、意見、AI に送る文",
    location:
      "Cloudflare のデータセンター。ルームは日本に近い地域を希望しているが、日本国内に限る保証はない",
  },
  {
    name: "PostHog, Inc.",
    country: "米国",
    purpose:
      "利用状況の計測（画面の閲覧と離脱、選んだ操作の種類、解説ページで押した動画の公開ID）",
    data: "閲覧した画面のパス（招待コード・ルーム ID を除く）、流入元、ブラウザ・OS・画面サイズ・おおよその地域、押したボタンや操作の種類と成功・失敗、ルームが進んだステップの種類と参加人数の帯。名前・メール・本文・声・AI に渡した文は送らない",
    location: "米国（PostHog Cloud US）",
  },
  {
    name: "Google LLC",
    country: "米国",
    purpose: "Google アカウントでのログイン、問い合わせフォーム",
    data: "ログインで受け取る名前・メールアドレス・アカウントの識別子、フォームに書いた内容",
    location: "Google のデータセンター",
  },
];

export type ChecklistAnswer = {
  no: number;
  group:
    | "Ⅰ. 選択するときのポイント"
    | "Ⅱ. 運用するときのポイント"
    | "Ⅲ. セキュリティ管理のポイント";
  item: string;
  question: string;
  /** 一言の回答。「利用企業で確認」は利用者側で決める項目。 */
  answer: string;
  detail: string;
};

/**
 * IPA「クラウドサービス安全利用チェックシート」15項目への回答。
 * item・question はチェックシートの文言のまま写す。
 */
export const IPA_CHECKLIST: readonly ChecklistAnswer[] = [
  {
    no: 1,
    group: "Ⅰ. 選択するときのポイント",
    item: "どの業務で利用するか明確にする",
    question:
      "どの業務をクラウドサービスで行い、どの情報を扱うかを検討し、業務の切り分けや運用ルールを明確にしましたか？",
    answer: "利用企業で確認",
    detail:
      "Idea Boost は、チームで課題を出し、問いを決め、アイデアを出して1つに決めるまでの話し合いに使うサービスです。扱う情報は付箋に書く文と参加者の表示名です。",
  },
  {
    no: 2,
    group: "Ⅰ. 選択するときのポイント",
    item: "クラウドサービスの種類を選ぶ",
    question:
      "業務に適したクラウドサービスを選定し、どのようなメリットがあるか確認しましたか？",
    answer: "利用企業で確認",
    detail:
      "ブラウザだけで使え、インストールは要りません。料金は無料です（利用規約 第2条）。",
  },
  {
    no: 3,
    group: "Ⅰ. 選択するときのポイント",
    item: "取扱う情報の重要度を確認する",
    question:
      "クラウドサービスで取扱う情報が漏えい、改ざん、消失したり、サービスが停止した場合の影響を確認しましたか？",
    answer: "利用企業で確認",
    detail:
      "今の共用の環境では、権限を持つ運営者が共有成果を閲覧します。個人情報や機密情報は入力しないでください。機密を扱う場合は、運営者が成果を読まない設定にできる専用環境（個別に相談）をご検討ください。",
  },
  {
    no: 4,
    group: "Ⅰ. 選択するときのポイント",
    item: "セキュリティのルールと矛盾しないようにする",
    question:
      "自社のルールとクラウドサービス活用との間に矛盾や不一致が生じませんか？",
    answer: "利用企業で確認",
    detail:
      "保存場所（日本国内に限る保証はない）、運営者の閲覧、米国の事業者への委託が、自社のルールに合うかをご確認ください。",
  },
  {
    no: 5,
    group: "Ⅰ. 選択するときのポイント",
    item: "クラウド事業者の信頼性を確認する",
    question: "クラウドサービスを提供する事業者は信頼できる事業者ですか？",
    answer: "一部対応",
    detail:
      "運営者は{operator}です。Idea Boost の開発元は ISMS などの第三者認証を取得していません。基盤の Cloudflare は ISO 27001・SOC 2 Type II などを公開しています。Cloudflare は2026年1月に政府情報システムのためのセキュリティ評価制度（ISMAP）への登録を発表しましたが、発表は政府向けの「Cloudflare for Government」の枠組みとして説明されており、Idea Boost が使う契約が登録の対象かは確かめていません。",
  },
  {
    no: 6,
    group: "Ⅰ. 選択するときのポイント",
    item: "クラウドサービスの安全・信頼性を確認する",
    question:
      "サービスの稼働率、障害発生頻度、障害時の回復目標時間などのサービス品質保証は示されていますか？",
    answer: "未対応",
    detail:
      "稼働率や回復目標時間の保証（SLA）はありません。無料のサービスとして現状のまま提供しています（利用規約 第10条）。",
  },
  {
    no: 7,
    group: "Ⅱ. 運用するときのポイント",
    item: "管理担当者を決める",
    question:
      "クラウドサービスの特性を理解した管理担当者を社内に確保していますか？",
    answer: "利用企業で確認",
    detail:
      "ルームに管理者（ホスト）はなく、参加者は全員同じ操作ができます。企業ごとの管理者の画面はありません。専用環境では、だれを入れるか・AI を使うかを環境の設定で決めます。",
  },
  {
    no: 8,
    group: "Ⅱ. 運用するときのポイント",
    item: "利用者の範囲を決める",
    question:
      "クラウドサービスを適切な利用者のみが利用可能となるように管理できていますか？",
    answer: "一部対応",
    detail:
      "ルームごとに招待コード（6文字）か招待 URL を配り、知っている人だけが入れます。総当たりを遅くするため、招待コードを試せる回数をアカウントごとにおよそ1分30回に抑えています（目安で、厳密な上限ではありません）。招待コードと URL は社内の連絡手段だけで共有してください。専用環境では、社内のドメインのアカウントだけに制限でき、招待コードに期限を付けられ、社内のネットワーク（IP アドレス）からだけ使えるようにできます。どの環境でも、ルームの参加者が入室を締め切れます。入室の承認はありません。",
  },
  {
    no: 9,
    group: "Ⅱ. 運用するときのポイント",
    item: "利用者の認証を厳格に行う",
    question:
      "パスワードなどの認証機能について適切に設定・管理は実施できていますか？（共有しない、複雑にするなど）",
    answer: "一部対応",
    detail:
      "Idea Boost はパスワードを持ちません。Google ログインでは、Google アカウントの2段階認証などの設定がそのまま使われます。共用の環境では名前だけのゲストでも参加できます。専用環境では、ゲストを使えなくし、社内のドメインの Google Workspace のアカウントだけにできます。ログインは最後に更新されてから7日で切れます。SSO（SAML など）は未対応です。",
  },
  {
    no: 10,
    group: "Ⅱ. 運用するときのポイント",
    item: "バックアップに責任を持つ",
    question:
      "サービス停止やデータの消失・改ざんなどに備えて、重要情報を手元に確保して必要なときに使えるようにしていますか？",
    answer: "一部対応",
    detail:
      "完了したルームの成果は、テキスト（.txt）と画像（.png）で保存でき、コピーもできます。全ルームの一括の書き出しはありません。Cloudflare の機能で過去30日の時点には戻せますが、運営者側の復元の手順と目標時間は約束していません。",
  },
  {
    no: 11,
    group: "Ⅲ. セキュリティ管理のポイント",
    item: "付帯するセキュリティ対策を確認する",
    question:
      "サービスに付帯するセキュリティ対策が具体的に公開されていますか？",
    answer: "対応",
    detail:
      "このページで公開しています。通信は HTTPS で暗号化し、保存時の暗号化は Cloudflare の機能です。サーバーの OS と実行環境は Cloudflare が管理します。専用環境では、接続できる IP アドレスの範囲を設定で絞れます。",
  },
  {
    no: 12,
    group: "Ⅲ. セキュリティ管理のポイント",
    item: "利用者サポートの体制を確認する",
    question:
      "サービスの使い方がわからないときの支援（ヘルプデスクやFAQ）は提供されていますか？",
    answer: "一部対応",
    detail:
      "問い合わせフォームと、紹介ページのよくある質問、アイデア出しの進め方の解説ページがあります。電話の窓口、受付時間と回答までの期限の約束はありません。",
  },
  {
    no: 13,
    group: "Ⅲ. セキュリティ管理のポイント",
    item: "利用終了時のデータを確保する",
    question:
      "サービスの利用が終了したときの、データの取扱い条件について確認しましたか？",
    answer: "一部対応",
    detail:
      "ルームの中身と成果は期限で自動で削除し、何をいつ消したかを本文なしで記録します（下の「保存期間と削除」）。専用環境では保存期間を0日・30日・90日・180日から選べ、利用を終えるときはルームを指定してすぐに消せます。ログインの情報は、利用者が自分でアカウントを削除すると削除します。ゲストは最後に使ってから8日で自動で削除します。",
  },
  {
    no: 14,
    group: "Ⅲ. セキュリティ管理のポイント",
    item: "適用法令や契約条件を確認する",
    question:
      "個人情報保護などを想定し、一般的契約条件の各項目について確認しましたか？",
    answer: "対応",
    detail:
      "利用規約と「保存とプライバシーについて」で、運営者が入力した内容を閲覧する条件、保存期間、外国にある事業者の利用を定めています。準拠法は日本法です。委託先はこのページの一覧のとおりです。",
  },
  {
    no: 15,
    group: "Ⅲ. セキュリティ管理のポイント",
    item: "データ保存先の地理的所在地を確認する",
    question:
      "データがどの国や地域に設置されたサーバーに保存されているか確認しましたか？",
    answer: "一部対応",
    detail:
      "Cloudflare（米国の事業者）のデータセンターに保存します。新しく作るルームは日本に近い地域に置くよう希望（配置のヒント）を渡していますが、保証ではなく、日本国内だけに保存することは保証できません。計測の記録は PostHog の米国のサーバーに保存します。",
  },
];
