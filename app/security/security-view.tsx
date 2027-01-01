import Link from "next/link";
import type { ReactNode } from "react";
import {
  DEFAULT_OUTCOME_RETENTION_DAYS,
  type OutcomeRetentionDays,
} from "@/contracts/access-controls";
import { SITE_OPERATOR, type SiteOperator } from "@/features/landing";
import {
  AI_USES,
  ENTERPRISE_OPTIONS,
  IPA_CHECKLIST,
  OPTION_STATUS_LABEL,
  type OptionStatus,
  SECURITY_FAQ,
  SECURITY_UPDATED_AT,
  SOURCES,
  type SourceKey,
  SUBPROCESSORS,
} from "./security-content";

const linkClass = "underline underline-offset-4";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-4 space-y-3 print:break-inside-auto"
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="leading-relaxed">{children}</p>;
}

/** 外部の事実の出典。番号は下の「出典」の並びに合わせる。 */
function Cite({ source }: { source: SourceKey }) {
  const index = Object.keys(SOURCES).indexOf(source) + 1;
  return (
    <a
      href={`#source-${SOURCES[source].id}`}
      className="ml-0.5 align-super text-xs text-primary underline underline-offset-2"
      aria-label={`出典${index}`}
    >
      [{index}]
    </a>
  );
}

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${year}年${month}月${day}日`;
}

const tableClass =
  "w-full border-collapse text-left text-sm leading-relaxed [&_td]:border-t [&_td]:border-border [&_td]:p-2 [&_td]:align-top [&_th]:p-2 [&_tbody_th]:border-t [&_tbody_th]:border-border [&_th]:align-top [&_th]:font-semibold [&_thead_th]:whitespace-nowrap [&_thead_th]:text-muted-foreground max-sm:[&_tbody_td]:block max-sm:[&_tbody_td]:border-0 max-sm:[&_tbody_td]:pt-0 max-sm:[&_tbody_th]:block max-sm:[&_tbody_th]:border-0 max-sm:[&_thead]:sr-only max-sm:[&_tr]:block max-sm:[&_tr]:border-t max-sm:[&_tr]:border-border max-sm:[&_tr]:py-2";

function TableScroll({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-2 overflow-x-auto print:mx-0 print:overflow-visible">
      {children}
    </div>
  );
}

const STATUS_CLASS: Record<OptionStatus, string> = {
  available: "border-state-decided-text text-state-decided-text",
  dedicated: "border-state-decided-text text-state-decided-text",
  consult: "border-line-strong text-muted-foreground",
  planned: "border-warning text-warning",
  unsupported: "border-danger-text text-danger-text",
  unavailable: "border-danger-text text-danger-text",
};

function StatusBadge({ status }: { status: OptionStatus }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full border px-2 text-xs font-bold leading-5 ${STATUS_CLASS[status]}`}
    >
      {OPTION_STATUS_LABEL[status]}
    </span>
  );
}

/** データの流れ。印刷しても読めるよう、図形ではなく枠と文字で描く。 */
function DataFlow() {
  return (
    <figure className="space-y-2">
      <div className="grid gap-3 text-sm sm:grid-cols-[1fr_2fr]">
        <div className="space-y-3">
          <div className="rounded-lg border-2 border-foreground p-3">
            <p className="font-bold">利用者のブラウザ</p>
            <p className="text-muted-foreground">
              Google ログインか、名前だけのゲスト。招待コードか招待 URL で入室
            </p>
          </div>
          <p className="text-center text-muted-foreground sm:text-left">
            ↓ HTTPS で暗号化して送る
          </p>
          <div className="rounded-lg border border-dashed border-line-strong p-3">
            <p className="font-bold">PostHog（米国）</p>
            <p className="text-muted-foreground">
              匿名の画面の閲覧と操作の種類だけ。本文・声・名前・録画は送らない
            </p>
          </div>
          <div className="rounded-lg border border-dashed border-line-strong p-3">
            <p className="font-bold">Google（米国）</p>
            <p className="text-muted-foreground">ログインのときだけ</p>
          </div>
        </div>
        <div className="space-y-2 rounded-lg border-2 border-foreground p-3">
          <p className="font-bold">
            Cloudflare（米国の事業者。日本に近い地域を希望、保証はなし）
          </p>
          <div className="rounded-md border p-2">
            <p className="font-bold">Workers（ideaboost.dev）</p>
            <p className="text-muted-foreground">画面と API の入口</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-md border p-2">
              <p className="font-bold">
                ルームの中身と参加状況（Durable Objects）
              </p>
              <p className="text-muted-foreground">
                付箋・参加者の表示名・投票・決定・共有成果
              </p>
            </div>
            <div className="rounded-md border p-2">
              <p className="font-bold">ロビー（D1）</p>
              <p className="text-muted-foreground">
                ログインの情報、ルームと招待コード、共有成果の写し、意見
              </p>
            </div>
            <div className="rounded-md border p-2">
              <p className="font-bold">Workers AI</p>
              <p className="text-muted-foreground">
                付箋のグループ分け、意味の近い付箋の検索、1人のルームで書くときの聞き方、「言葉をつまむ」の言葉、始める前の流れの相談、成果の調査の手順と依頼文、依頼文の雛形の例、端末の中で文字にしない声。送る物は下の「AI
                の使い方」
              </p>
            </div>
            <div className="rounded-md border p-2">
              <p className="font-bold">Workers Logs</p>
              <p className="text-muted-foreground">
                エラーとアクセスの記録。7日で削除
              </p>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="text-sm text-muted-foreground">
        図：データの流れと保存先。実線の枠が Idea Boost
        の本体、破線の枠が外部の事業者です。
      </figcaption>
    </figure>
  );
}

const CHECKLIST_GROUPS = [...new Set(IPA_CHECKLIST.map((row) => row.group))];

const TOC = [
  ["summary", "要点"],
  ["flow", "データの流れと保存先"],
  ["encryption", "暗号化と記録"],
  ["retention", "保存期間と削除"],
  ["ai", "AI の使い方"],
  ["analytics", "利用状況の計測"],
  ["subprocessors", "委託先"],
  ["access", "入室の仕組み"],
  ["operator-access", "運営者が見られる範囲"],
  ["enterprise", "企業向けの選択肢"],
  ["checklist", "IPA チェックシートへの回答"],
  ["contact", "問い合わせ窓口"],
  ["sources", "出典"],
] as const;

export type SecurityViewProps = {
  // 専用環境では導入企業の運営者名と窓口に差し替える（OPERATOR_NAME など）。
  operator?: SiteOperator;
  // 専用環境の設定（contracts/deployment-settings.ts）。本文は共用の環境の説明のため、
  // ideaboost.dev と違う環境では冒頭でこの環境の設定を示す。
  environment?: {
    operatorOutcomeAccess: boolean;
    aiFeatures: boolean;
    allowedEmailDomains: readonly string[] | null;
    // contracts/access-controls.ts の設定。null は期限なし・制限なし。
    inviteCodeMaxAgeHours: number | null;
    outcomeRetentionDays: OutcomeRetentionDays;
    ipRestricted: boolean;
  };
};

/** 共用の環境と違う専用環境で、本文との違いを冒頭で示す。 */
function DedicatedEnvironmentNotice({
  operator,
  environment,
}: Required<SecurityViewProps>) {
  const items = [
    environment.operatorOutcomeAccess
      ? null
      : "運営者向けに共有成果と進行の記録の本文を保存せず、運営者の閲覧機能はありません（下の「運営者が見られる範囲」は当てはまりません）。",
    environment.aiFeatures
      ? null
      : "AI のボタンを出さず、Idea Boost は AI を使いません（下の「AI の使い方」の「いつ・何を」は当てはまりません。参加者が自分の AI をつなぐ機能は、別の設定です）。",
    environment.allowedEmailDomains === null
      ? null
      : `ログインできるのは ${environment.allowedEmailDomains.join("・") || "（なし）"} の Google Workspace のアカウントだけで、ゲストは使えません。`,
    environment.inviteCodeMaxAgeHours === null
      ? null
      : environment.inviteCodeMaxAgeHours === 0
        ? "招待コードと招待 URL では新しく入れません（設定を読めないため、絞る側にしています）。"
        : `ルームを作ってから${environment.inviteCodeMaxAgeHours}時間を過ぎた招待コードと招待 URL では、新しく入れません（参加済みの人は入り直せます）。`,
    environment.outcomeRetentionDays === DEFAULT_OUTCOME_RETENTION_DAYS
      ? null
      : `共有成果・進行の記録・完了したルームは、${environment.outcomeRetentionDays === 0 ? "最後の利用または完了から24時間" : `${environment.outcomeRetentionDays}日`}で自動で削除します（下の「保存期間と削除」の180日より短い）。`,
    environment.ipRestricted
      ? "指定した IP アドレスの範囲（社内のネットワークなど）からだけ使えます。"
      : null,
  ].filter((item): item is string => item !== null);
  return (
    <aside
      aria-label="この環境の設定"
      className="space-y-2 rounded-lg border border-line-strong bg-muted p-4 text-sm leading-relaxed"
    >
      <p className="font-semibold">この環境は{operator.name}の専用環境です。</p>
      <p>
        このページの本文は、共用の環境（ideaboost.dev）の説明です。この環境の設定は次のとおりです。
      </p>
      {items.length > 0 ? (
        <ul className="list-disc space-y-1 pl-6">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p>
          運営者の閲覧・AI・ログイン・入室・保存期間・接続元の設定は、共用の環境と同じです。
        </p>
      )}
    </aside>
  );
}

const SHARED_ENVIRONMENT = {
  operatorOutcomeAccess: true,
  aiFeatures: true,
  allowedEmailDomains: null,
  inviteCodeMaxAgeHours: null,
  outcomeRetentionDays: DEFAULT_OUTCOME_RETENTION_DAYS,
  ipRestricted: false,
} as const satisfies Required<SecurityViewProps>["environment"];

function isSharedEnvironment({
  operator,
  environment,
}: Required<SecurityViewProps>): boolean {
  return (
    operator.name === SITE_OPERATOR.name &&
    operator.contactUrl === SITE_OPERATOR.contactUrl &&
    environment.operatorOutcomeAccess &&
    environment.aiFeatures &&
    environment.allowedEmailDomains === null &&
    environment.inviteCodeMaxAgeHours === null &&
    environment.outcomeRetentionDays === DEFAULT_OUTCOME_RETENTION_DAYS &&
    !environment.ipRestricted
  );
}

export function SecurityView({
  operator = SITE_OPERATOR,
  environment = SHARED_ENVIRONMENT,
}: SecurityViewProps) {
  const contactLink = (
    <a
      href={operator.contactUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClass}
    >
      {operator.contactLabel}
    </a>
  );
  return (
    <main className="flex-1 overflow-y-auto bg-muted/30 p-4 sm:p-6 print:overflow-visible print:bg-white print:p-0">
      <article className="mx-auto max-w-3xl space-y-10 rounded-lg border bg-card p-5 sm:p-10 print:max-w-none print:border-0 print:p-0">
        <header className="space-y-3">
          <p className="text-sm text-muted-foreground">Idea Boost</p>
          <h1 className="text-2xl font-semibold">セキュリティとデータの扱い</h1>
          <P>
            企業や学校で Idea Boost
            を使うか判断するときのために、データをどこに保存し、だれが見られ、いつ消えるかをまとめました。できないことは「対応できない」「対応予定」と書いています。
          </P>
          <p className="text-sm text-muted-foreground">
            更新日：{formatDate(SECURITY_UPDATED_AT)}　運営者：
            {operator.name}
          </p>
          {isSharedEnvironment({ operator, environment }) ? null : (
            <DedicatedEnvironmentNotice
              operator={operator}
              environment={environment}
            />
          )}
          <nav aria-label="目次" className="print:hidden">
            <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {TOC.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className={linkClass}>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </header>

        <Section id="summary" title="要点">
          <dl className="space-y-4">
            {SECURITY_FAQ.map((item) => (
              <div key={item.question} className="space-y-1">
                <dt className="font-semibold">{item.question}</dt>
                <dd className="leading-relaxed">{item.answer}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="flow" title="データの流れと保存先">
          <DataFlow />
          <P>
            ルームの中身と参加状況は Durable
            Objects、ルームをまたぐ情報（ログインの情報・招待コード・共有成果の写し・意見）は
            D1 に保存し、どちらも Cloudflare,
            Inc.（米国）のサービスです。ルームの内容とログインの情報は
            Cloudflare にだけ保存し、運営者の手元の PC
            には保存しません。ほかに、計測の記録は PostHog（米国。AWS
            の米国の地域）に、ログインは Google に送ります（下の「委託先」）。
          </P>
          <P>
            Cloudflare では、D1 は作成を指示した場所に近い地域に、Durable
            Objects は最初に使われた場所に近い地域に置かれます
            <Cite source="d1Location" />
            <Cite source="doLocation" />
            。新しく作るルームと参加状況（Durable
            Objects）には、アジア太平洋の北東（apac-ne）に置くよう配置のヒントを渡しています。ヒントは
            Cloudflare
            の努力目標で、保証ではありません。ヒントを入れる前に作られたルームと、ideaboost.dev
            のロビー（D1）は、地域を指定せずに作りました（専用環境の D1
            は、作るときにアジア太平洋を指定します）。保存場所を保証できる指定は
            EU・米国・FedRAMP だけで、日本の指定はありません。そのため、
            <strong>日本国内だけに保存することは今は保証できません。</strong>
          </P>
          <P>
            Cloudflare は ISO 27001・SOC 2 Type II などの認証を公開しています
            <Cite source="trustHub" />
            。また、2026年1月に政府情報システムのためのセキュリティ評価制度（ISMAP）への登録を発表しました
            <Cite source="ismap" />
            。発表では、政府向けの「Cloudflare for
            Government」の枠組みとして説明されており、Idea Boost
            が使う契約が登録の対象かは確かめていません。
          </P>
        </Section>

        <Section id="encryption" title="暗号化と記録">
          <ul className="list-disc space-y-2 pl-6 leading-relaxed">
            <li>
              <strong>通信：</strong>
              ブラウザとの通信は HTTPS（リアルタイムの同期は
              WSS）で暗号化します。
            </li>
            <li>
              <strong>保存時：</strong>
              Cloudflare が D1 と Durable Objects のデータを AES-256
              で暗号化して保存します
              <Cite source="d1Security" />
              <Cite source="doSecurity" />
              。鍵は Cloudflare が管理します。Idea Boost
              自身で項目ごとの暗号化はしていません。
            </li>
            <li>
              <strong>ログインの状態：</strong>
              署名付きの
              Cookie（HttpOnly・Secure）で持ち、最後に更新されてから7日で切れます。Idea
              Boost はパスワードを保存しません。
            </li>
            <li>
              <strong>記録：</strong>
              エラーとアクセスの記録を Cloudflare の Workers Logs に7日残します
              <Cite source="workersLogs" />
              。アクセスの記録には、開いた URL（招待コードやルーム ID
              を含む）が残ります。閲覧できるのは運営者の Cloudflare
              アカウントのメンバーだけです。アプリが出す記録には、付箋の本文や秘密の値を含めません。
            </li>
            <li>
              <strong>サーバーの管理：</strong>
              サーバーの OS と実行環境は Cloudflare
              が管理します。依存するソフトウェアの更新は自動で提案される仕組み（Renovate）で取り込んでいます。
            </li>
          </ul>
        </Section>

        <Section id="retention" title="保存期間と削除">
          <TableScroll>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">データ</th>
                  <th scope="col">保存期間と削除</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">作業中のルーム（付箋・参加者・投票など）</th>
                  <td>
                    全員の退出・解散、または参加者全員の接続が切れてから24時間で削除
                  </td>
                </tr>
                <tr>
                  <th scope="row">共有成果と進行の記録</th>
                  <td>
                    完了したルームは初回完了から180日、未完了は最後の利用から180日で自動で削除
                  </td>
                </tr>
                <tr>
                  <th scope="row">完了したルームの見返しと AI が作った文</th>
                  <td>完了から180日で自動で削除</td>
                </tr>
                <tr>
                  <th scope="row">意見（フィードバック）</th>
                  <td>送信から30日で自動で削除</td>
                </tr>
                <tr>
                  <th scope="row">エラーとアクセスの記録</th>
                  <td>7日（Cloudflare の Workers Logs）</td>
                </tr>
                <tr>
                  <th scope="row">ログインの情報（名前・メールアドレス）</th>
                  <td>
                    本人がメニューの「アカウントを削除」で削除するまで保存。ゲストは最後に使ってから8日で自動で削除
                  </td>
                </tr>
              </tbody>
            </table>
          </TableScroll>
          <P>
            削除したデータは、利用者の操作では戻せません。なお、Cloudflare
            の機能で、D1 と Durable Objects は過去30日の時点に戻せるため
            <Cite source="d1TimeTravel" />
            <Cite source="doRecovery" />
            、削除したデータも最長30日は Cloudflare
            の中に残り、運営者は障害のときなどにその時点へ戻せます。残したい成果は、完了したルームの画面からテキスト（.txt）か画像（.png）で保存できます。詳しい決まりは「
            <Link href="/privacy" className={linkClass}>
              保存とプライバシーについて
            </Link>
            」にあります。
          </P>
          <P>
            共有成果・進行の記録・完了したルームを消すと、どのルームの・何を・いつ・なぜ（保存期間か、依頼による即時削除か）消したかを記録します。本文と参加者は記録しません。ルームをすぐに消したいときは、問い合わせ窓口で受け付けます。企業ごとの専用環境では、上の180日を0日（24時間）・30日・90日に短くできます。
          </P>
        </Section>

        <Section id="ai" title="AI の使い方">
          <ul className="list-disc space-y-2 pl-6 leading-relaxed">
            <li>
              <strong>いつ・何を：</strong>
              次の{AI_USES.length}つのときだけです。
              <ol className="mt-2 list-decimal space-y-2 pl-6">
                {AI_USES.map((use) => (
                  <li key={use.when}>
                    <strong>{use.when}：</strong>
                    {use.sends}
                  </li>
                ))}
              </ol>
            </li>
            <li>
              <strong>送らないもの：</strong>
              名前・アカウント
              ID。共有していない付箋の本文（1人のルームで聞き方を作るときを除く）。
            </li>
            <li>
              <strong>どこへ：</strong>
              Cloudflare の Workers AI（Cloudflare
              が動かすオープンなモデル）だけです。OpenAI や Anthropic
              などのほかの AI の事業者には送りません（下の、参加者が自分で外部の
              AI を開く・つなぐ場合を除く）。
            </li>
            <li>
              <strong>学習に使わない根拠：</strong>
              Cloudflare は、Workers AI で処理した入力と出力を AI
              の学習に使わないと公開しています
              <Cite source="workersAi" />。
            </li>
            <li>
              作られたグループ名・書く物を引き出す聞き方・流れの相談で書いた場面の文と返った案・手順・依頼文・雛形の例はルームの記録として保存し、ルームの内容と一緒に削除します（完了したルームは完了から180日）。
            </li>
            <li>
              <strong>外部の AI を開く機能：</strong>
              成果画面の「ほかの AI
              で形にする」は、決定内容・共有した付箋の文・入力した補足の条件（対象・場面）を入れた依頼文で、ChatGPT・Claude・Gemini
              などを新しいタブで開きます。依頼文は利用者のブラウザから URL
              かクリップボードで渡し、Idea Boost
              のサーバーからは送りません。名前やルームの情報は入れません。開いた先では、その
              AI のサービスの規約に従います。専用環境で AI
              を使わない設定にすると、この機能も出ません。成果から続けたフリーボードの依頼文の雛形も、コピーして
              Stitch を開くときに同じように渡します。
            </li>
            <li>
              <strong>自分の AI をつなぐ機能：</strong>
              参加者がつないだ AI（Claude など）には、その人が頼んだときに、Idea
              Boost
              のサーバーから、その人が見られる成果と、参加したルームで盤面に共有された付箋などを渡します。渡す物は「
              <Link href="/privacy" className={linkClass}>
                保存とプライバシーについて
              </Link>
              」にあります。渡した後は、その AI のサービスの規約に従います。
            </li>
          </ul>
        </Section>

        <Section id="analytics" title="利用状況の計測">
          <P>
            紹介の仕方と使い勝手を改善するため、画面の閲覧と離脱、押したボタンや操作の種類を
            PostHog（PostHog, Inc.、米国のサーバー
            <Cite source="posthog" />
            ）へ送ります。
          </P>
          <ul className="list-disc space-y-2 pl-6 leading-relaxed">
            <li>
              <strong>送るもの：</strong>
              閲覧した画面のパス、流入元（utm
              など）、参照元サイトのドメイン、ブラウザ・OS・画面サイズ・おおよその地域、押したボタンや操作の種類とその成功・失敗（トップや解説ページのボタン、ホームで選んだテーマの例や流れの種類、ルームが進んだステップの種類と番号・参加人数の帯・完了、「まって！」、招待リンクのコピー、AI
              のボタンと結果、成果のコピー・保存・共有、「ほかの AI
              で形にする」の行き先、保存した「次の一歩」の欄、まとめマップ、フリーボードの枝の道具、音声入力のボタン・聞き始めたこと・声で書いた文を付箋にしたこと・聞けなかった理由の種類）
            </li>
            <li>
              <strong>送らないもの：</strong>
              名前・メールアドレス・アカウント
              ID、付箋や意見の本文、声、招待コード・ルーム
              ID、クリックした場所、画面の録画
            </li>
            <li>
              <strong>機能の利用：</strong>
              「ほかの AI で形にする」で外部の AI
              を開いたときに、目的・開いたサービス・渡し方（URL
              かクリップボード）だけを送ります。依頼文の本文は送りません。
            </li>
          </ul>
          <P>Do Not Track を有効にしたブラウザからは送りません。</P>
        </Section>

        <Section id="subprocessors" title="委託先（サブプロセッサ）">
          <TableScroll>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">事業者（所在国）</th>
                  <th scope="col">委託する処理</th>
                  <th scope="col">扱うデータ</th>
                  <th scope="col">保存先</th>
                </tr>
              </thead>
              <tbody>
                {SUBPROCESSORS.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">
                      {row.name}（{row.country}）
                    </th>
                    <td>{row.purpose}</td>
                    <td>{row.data}</td>
                    <td>{row.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Section>

        <Section id="access" title="入室の仕組み">
          <ul className="list-disc space-y-2 pl-6 leading-relaxed">
            <li>
              ルームには、招待コード（6文字）か招待 URL を知っている人が、Google
              ログインか名前だけのゲストで入れます。招待コードは推測されにくい乱数で作り、総当たりを遅くするため、試せる回数をアカウントごとにおよそ1分30回に抑えています（目安で、厳密な上限ではありません）。
            </li>
            <li>
              参加者はだれでも、招待の画面から「入室を締め切る」を入れられます。締め切ると、招待コードや
              URL
              を知っていても新しい人は入れず、いま参加している人だけが入り直せます。参加者が新しい人を承認してから入れる仕組み（入室の承認）はありません。
            </li>
            <li>
              ルームの中の操作とリアルタイムの同期は、そのルームの参加者だけができます。
            </li>
            <li>
              ルームに管理者（ホスト）はなく、参加者は全員同じ操作ができます。
            </li>
            <li>
              共用の環境には、企業や部署ごとの区切り（テナント）、社内ドメインだけの制限、IP
              アドレスの制限はなく、招待コードに期限はありません。企業ごとの専用環境なら、設定で社内ドメインだけの制限、招待コードの期限、IP
              アドレスの制限ができます（下の「企業向けの選択肢」）。SSO（SAML
              など）はどちらにもありません。
            </li>
          </ul>
        </Section>

        <Section id="operator-access" title="運営者が見られる範囲">
          <P>
            サービス改善のため、権限を持つ運営者は、保存期間内の全ルームの共有成果（決定内容・共有付箋・配置・グループ・票の合計・進行時刻）を閲覧し、外部のツール（AI
            を含む）で分析することがあります。管理画面から、期間内の成果を CSV
            か Markdown
            で書き出すこともあり、書き出したルームは閲覧の記録に残ります。共有本文は自動で匿名化されません。
            <strong>
              今の共用の環境には、個人情報や機密情報を書かないでください。
            </strong>
          </P>
          <P>
            共有していないメモ、作者の名前・メール、参加者一覧、個人別の投票先、画面の録画は、この閲覧機能の対象に含めません。意見は、意見専用の権限を持つ担当者だけが閲覧機能で読みます。
          </P>
          <P>
            ただし、障害の対応などのため、運営者の Cloudflare
            アカウントの管理者は、保存したデータ（ルームの中身・ログインの情報・意見を含む）に
            Cloudflare
            の管理機能から直接触れられます。上の除外は、アプリの閲覧機能の範囲です。運営者がアプリの閲覧機能で共有成果・進行の記録・意見を見たときと、閲覧の権限を付け外ししたときは、だれが・いつ・どのルームかを記録し、1年残します。
          </P>
        </Section>

        <Section id="enterprise" title="企業向けの選択肢">
          <TableScroll>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">選択肢</th>
                  <th scope="col">状態</th>
                  <th scope="col">内容</th>
                </tr>
              </thead>
              <tbody>
                {ENTERPRISE_OPTIONS.map((option) => (
                  <tr key={option.title}>
                    <th scope="row">{option.title}</th>
                    <td>
                      <StatusBadge status={option.status} />
                    </td>
                    <td>{option.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Section>

        <Section id="checklist" title="IPA チェックシートへの回答">
          <P>
            IPA「中小企業のためのクラウドサービス安全利用の手引き」の「クラウドサービス安全利用チェックシート」15項目への、Idea
            Boost の回答です
            <Cite source="ipa" />
            。「利用企業で確認」は、利用する企業が決める項目で、判断に使える情報を書いています。
          </P>
          <p className="text-sm text-muted-foreground print:hidden">
            ブラウザの印刷から PDF に保存できます。
          </p>
          <TableScroll>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">項目</th>
                  <th scope="col">回答</th>
                  <th scope="col">根拠・補足</th>
                </tr>
              </thead>
              {CHECKLIST_GROUPS.map((group) => (
                <tbody key={group}>
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={4}
                      className="bg-muted text-foreground"
                    >
                      {group}
                    </th>
                  </tr>
                  {IPA_CHECKLIST.filter((row) => row.group === group).map(
                    (row) => (
                      <tr key={row.no} className="print:break-inside-avoid">
                        <td className="tabular-nums max-sm:pb-0 max-sm:font-semibold">
                          <span className="sm:hidden">No.</span>
                          {row.no}
                        </td>
                        <th scope="row" className="min-w-40">
                          {row.item}
                          <span className="mt-1 block font-normal text-muted-foreground">
                            {row.question}
                          </span>
                        </th>
                        <td className="whitespace-nowrap font-semibold">
                          {row.answer}
                        </td>
                        <td className="min-w-56">
                          {row.detail.replace(
                            "{operator}",
                            () => operator.name,
                          )}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              ))}
            </table>
          </TableScroll>
        </Section>

        <Section id="contact" title="問い合わせ窓口">
          <P>
            運営者は{operator.name}
            です。セキュリティとデータの扱い、専用環境のご相談、データの削除の依頼は、
            {contactLink}で受け付けます。
          </P>
          <P>
            関連する文書：
            <Link href="/terms" className={linkClass}>
              利用規約
            </Link>
            ・
            <Link href="/privacy" className={linkClass}>
              保存とプライバシーについて
            </Link>
          </P>
        </Section>

        <Section id="sources" title="出典">
          <ol className="list-decimal space-y-1 pl-6 text-sm leading-relaxed">
            {Object.values(SOURCES).map((source) => (
              <li key={source.id} id={`source-${source.id}`}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${linkClass} break-words`}
                >
                  {source.label}
                </a>
                <span className="hidden break-all print:block">
                  {source.url}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted-foreground">
            外部の事業者の仕様は、更新日の時点で各社の公開ページを確かめた内容です。
          </p>
        </Section>

        <Link
          href="/"
          className="inline-flex min-h-11 items-center underline underline-offset-4 print:hidden"
        >
          トップへ
        </Link>
      </article>
    </main>
  );
}
