import Link from "next/link";
import {
  DEFAULT_OUTCOME_RETENTION_DAYS,
  type OutcomeRetentionDays,
} from "@/contracts/access-controls";
import { OPERATOR_AUDIT_RETENTION_DAYS } from "@/contracts/operator-audit";
import {
  ACCOUNT_DELETION_KEPT,
  ACCOUNT_DELETION_REMOVED,
  GUEST_AUTO_DELETION_NOTE,
} from "@/features/auth";
import { SITE_OPERATOR, type SiteOperator } from "@/features/landing";
export type PrivacyViewProps = {
  // false は OPERATOR_OUTCOME_ACCESS=disabled の専用環境。運営向けの保存と閲覧を止めている。
  operatorOutcomeAccess?: boolean;
  // false は AI_FEATURES=disabled の専用環境。AI のボタンを出さない。
  aiFeatures?: boolean;
  // false は VOICE_INPUT=disabled の専用環境。マイクのボタンを出さない。
  voiceInput?: boolean;
  // 専用環境の OUTCOME_RETENTION_DAYS。0 は会の直後に見る分（24 時間）だけ残す。
  outcomeRetentionDays?: OutcomeRetentionDays;
  // 専用環境では導入企業の運営者名と窓口に差し替える（OPERATOR_NAME など）。
  operator?: SiteOperator;
};

export function PrivacyView({
  operatorOutcomeAccess = true,
  aiFeatures = true,
  voiceInput = true,
  outcomeRetentionDays = DEFAULT_OUTCOME_RETENTION_DAYS,
  operator = SITE_OPERATOR,
}: PrivacyViewProps) {
  const period =
    outcomeRetentionDays === 0 ? "24時間" : `${outcomeRetentionDays}日間`;
  return (
    <main className="flex-1 overflow-y-auto bg-muted/30 p-6">
      <article className="mx-auto max-w-2xl space-y-8 rounded-lg border bg-card p-6 sm:p-10">
        <header className="space-y-3">
          <p className="text-sm text-muted-foreground">Idea Boost</p>
          <h1 className="text-2xl font-semibold">保存とプライバシーについて</h1>
          <p className="leading-relaxed">
            安心して話し合いを始めるために、共有した内容の扱いをご確認ください。
          </p>
        </header>
        {operatorOutcomeAccess ? (
          <>
            <section className="space-y-2">
              <h2 className="font-semibold">共有成果を自動保存します</h2>
              <p className="leading-relaxed">
                サービス改善のため、すべてのルームの決定内容と共有付箋・配置・グループを自動保存します。ステップを離れる直前の共有盤面、公開済みの「イチオシ！」「需要ありそう」の票の合計と進行時刻も保存します。未共有メモとその枚数、作者のID・氏名・メール、参加者一覧、個人別の投票先・シール位置、入力履歴、画面の画像・動画は、この記録には含めません。追加の登録や同意操作は必要ありません。
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-semibold">権限を持つ運営者が閲覧します</h2>
              <p className="leading-relaxed">
                サービス改善のため、権限を持つ運営者が保存期間内の全ルームの共有成果を閲覧し、外部のツール（AIを含む）で分析することがあります。
              </p>
              <p className="leading-relaxed">
                共有本文は自動で匿名化されません。氏名・連絡先などの個人情報や機密情報を書かないでください。
              </p>
              <p className="leading-relaxed">
                運営者が共有成果や意見を閲覧・書き出したときは、だれが・いつ・どのルームかを、本文を含めずに記録し、
                {OPERATOR_AUDIT_RETENTION_DAYS}日で削除します。
              </p>
            </section>
          </>
        ) : (
          <>
            <section className="space-y-2">
              <h2 className="font-semibold">
                共有成果はルームと本人の見返しのためだけに保存します
              </h2>
              <p className="leading-relaxed">
                決定内容と共有付箋・配置・グループ、ステップを離れる直前の共有盤面、公開済みの票の合計と進行時刻は、ルームの進行と、下の「完了したルームの見返し」のためだけに保存します。運営者が検索・閲覧するためのデータベースへは本文を写しません。未共有メモ、作者の氏名・メール、個人別の投票先、画面の画像・動画は、この記録に含めません。
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-semibold">運営者は共有成果を閲覧しません</h2>
              <p className="leading-relaxed">
                この環境では、運営者が全ルームの共有成果を閲覧する機能を止めています。共有成果を外部のツールで分析することもありません。
              </p>
            </section>
          </>
        )}
        <section className="space-y-2">
          <h2 className="font-semibold">
            完了したルームは完了から{period}見返せます
          </h2>
          <p className="leading-relaxed">
            完了時に在籍していた参加者と、「成果を残して退出」を選んで途中退出した参加者は、ホームの「過去の成果を見る」から成果と5つの場面を読み取り専用で見返せます。保存できなかった場面は理由を表示します。票数・順位・個人の投票先は表示しません。閲覧権を確認するため、対象の参加者のアカウントIDを保存します。「成果を残さず退出」を選ぶと、本人の一覧と閲覧権を残しません。他の参加者の成果や共有付箋は削除されません。
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">
            成果画面の「次の一歩」は、その成果を見られる参加者で共有します
          </h2>
          <p className="leading-relaxed">
            成果画面で書いた次の一歩（担当・やること・日付・進み具合）、仮説の一文、ストーリーボード、プレモーテムの理由、前提マップ、24時間ミニ実験の試し方と下書き、テストカード、学びカード、チェックインの日付、広げたい相手は、その成果を見返せる参加者全員が読み書きできます。書いた人の名前やアカウントIDは記録しません。運営者が全ルームの成果を閲覧する機能の対象には入れず、成果と同じく初回完了から
            {period}
            で自動削除します。カレンダー用のファイル（.ics）はあなたの端末に保存され、決めた内容は入れず、この成果に戻るリンクだけを載せます。ストーリーボードの画像はあなたの端末の中で作って保存し、サーバーには送りません。
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">期限を過ぎると削除します</h2>
          <p className="leading-relaxed">
            完了したルームの保存期限は初回完了から{period}
            です。閲覧・再取得・退出で延長されません。未完了のルームの共有成果は最後の利用から
            {period}
            保持します。期限以後は閲覧できず、本文・盤面・閲覧者と索引を自動削除します。持ち帰りたい成果はテキスト保存・コピーしてください。導入前に完了済みのルームは本人向け再訪の対象外です。
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">任意で送った意見を改善に使います</h2>
          <p className="leading-relaxed">
            意見を送ると、種類・対象のステップ・任意の文章・任意の使いやすさ評価・送信日時・ルームを記録します。付箋本文・未共有メモ・投票先は自動添付しません。投稿者の氏名・メール・IDは意見に保存しませんが、文章やルームから誰が書いたか分かる場合があります。氏名や連絡先を書かないでください。
          </p>
          <p className="leading-relaxed">
            意見専用の閲覧権限を持つ開発・検証担当者が、Googleログインして確認します。通常のルーム参加者には意見を表示しません。共有成果の閲覧権限だけでは意見を読めません。
          </p>
          <p className="leading-relaxed">
            意見は送信から30日間保存します。ルームの利用・閲覧・退出では期限を変えません。期限後は閲覧を停止し、1時間ごとの処理で削除します。処理に失敗した場合も閲覧停止を維持し、次の処理で削除を再試行します。本人用の編集・削除画面はありません。運営者は受付IDを指定して緊急削除できます。緊急削除後の再送による復活を防ぐため、受付IDのハッシュと失効時刻だけを記録します。失効期間は最長48時間で、期間終了後に1時間ごとの処理で物理削除します。削除に失敗した場合は次回再試行するため、その間はハッシュが残ります。本文・ルーム・投稿者の情報はこの失効記録に残しません。
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">利用状況の計測にPostHogを使います</h2>
          <p className="leading-relaxed">
            どこから訪れた人がどれだけ利用を始めたかを知り、紹介の仕方と使い勝手を改善するため、画面の閲覧と離脱、押したボタンや操作の種類をPostHog,
            Inc.（米国）が提供する計測サービス「PostHog」の米国のサーバーへ送ります。送るのは、閲覧した画面のパス、URLに付いた流入元の情報（utm_source・utm_medium・utm_campaignなど）、参照元サイトのドメイン、ブラウザ・OS・画面サイズ・おおよその地域です。あわせて、押したボタンや操作の種類と、その成功・失敗も送ります。たとえば、トップや解説ページで押したボタンの種類、トップのどの場面まで見たか、ログインの画面で押した入り方（Google・ゲスト）と入れたか、解説ページで再生した・YouTubeで開いた動画（公開している動画のID）、ホームで押したテーマの例・選んだ流れの種類（例：プリセット・自分で組み立てた流れ）・流れを残したこと、ルームが進んだステップの種類と番号・参加人数の帯（例：3〜4人）・完了したこと、そのルームで初めて付箋を出したときのステップの種類、「まって！」を押したこと、共有のステップでリアクションを押した数の帯（誰が押したか・誰に向けたかは送りません）、付箋のコメントを開いたこと・書いたこと、書き出しや考えるヒントを押したこととその種類、招待リンクをコピーしたこと、AIのボタン（例：グループ分け・流れの相談・成果画面の手順や依頼文）を押したことと結果、成果をコピー・保存・共有したこと、完了したときのアイデアのカードを開いたことと画像の渡し方の種類（例：保存・X）、成果画面の「ほかの
            AI
            で形にする」で選んだ目的と行き先のAIの種類（例：競合を調べる・ChatGPT）、「次の一歩」で保存した欄の種類やミニ実験で選んだ試し方の種類、まとめマップを見たことと枝を開いた段の種類、フリーボードで使った枝の道具の種類と置いた図形・文字の種類、盤面に画像や画面を置けたか（置いた入口と枚数の帯、置けなかった理由の種類）、完了後の盤面でAIに頼んだこと（選んだ物の数の帯）と「一区切り！」で選んだ次の道、音声入力のボタンを押したこと・聞き始めたこと・聞き終わったときに文が入ったかどうか・声で書いた文を付箋にしたこと・聞けなかった理由の種類（例：マイクの権限がない）です。トップの見出しを人によって替えて比べるときは、どの見出しを見せたかも送り、同じ人に同じ見出しを出すため、その種類だけをCookieで端末に覚えます。声、書いた文、コメントの本文、テーマ、AIに渡した文と返った文は送りません。
          </p>
          <p className="leading-relaxed">
            招待コード・ルームID・成果IDはパスから取り除いて送ります。ほかのURLのクエリやハッシュ、参照元の検索語も送りません。名前・メール・アカウントID、付箋や意見の本文、クリックした場所、画面の録画は送らないため、計測の記録から誰の操作かは分かりません。IPアドレスは保存しない設定にしています。
          </p>
          <p className="leading-relaxed">
            匿名の識別子はcookieではなくブラウザのlocalStorageに保存します。Do
            Not Trackを有効にしたブラウザからは送りません。
          </p>
        </section>
        {/* PostHogへは送らず、Do Not Trackでも止まらないので、上の節に入れない。 */}
        <div className="space-y-2">
          <p className="leading-relaxed">
            画面でエラーが起きたときは、エラーの種類・画面・コードの位置を記録します。
          </p>
          <p className="leading-relaxed">
            障害を調べるためのログには、接続元（IPアドレスなど）も残ります。
          </p>
        </div>
        <section className="space-y-2">
          <h2 className="font-semibold">
            解説ページの動画のプレーヤーは、押したときだけ読み込みます
          </h2>
          <p className="leading-relaxed">
            解説ページの動画は、最初は動画の画像（YouTubeのサーバーから表示）と題だけを出します。再生を押したときに初めて、Google
            LLCが提供するYouTubeのプレーヤーをCookieを使わない埋め込み（youtube-nocookie.com）で読み込みます。再生した後の情報の扱いは、Googleのプライバシーポリシーに従います。
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">ログインの情報を保存します</h2>
          <p className="leading-relaxed">
            Googleでログインすると、本人の確認と表示のため、Googleから受け取る名前・メールアドレス・アカウントの識別子と、仲間に表示される名前を保存します。ゲストでは、仲間に表示される名前を保存します。Googleのログインの情報は、アカウントを削除するまで保存します。
          </p>
          <p className="leading-relaxed">{GUEST_AUTO_DELETION_NOTE}</p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">いつでもアカウントを削除できます</h2>
          <p className="leading-relaxed">
            ログイン中のメニューの「アカウントを削除」から、アカウントとあなたに結び付いたデータを削除できます。削除は取り消せず、ほかの端末のログインも使えなくなります。
          </p>
          <p className="leading-relaxed">削除するもの：</p>
          <ul className="list-disc space-y-1 pl-6 leading-relaxed">
            {ACCOUNT_DELETION_REMOVED.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="leading-relaxed">残るもの：</p>
          <ul className="list-disc space-y-1 pl-6 leading-relaxed">
            {ACCOUNT_DELETION_KEPT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <Link
            href="/account/delete"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            アカウントを削除する
          </Link>
        </section>
        {aiFeatures ? (
          <section className="space-y-2">
            <h2 className="font-semibold">AIを使う場面</h2>
            <p className="leading-relaxed">
              グループ化のステップ（課題の1-3と、問いのグループ化）では、似た付箋のグループを作るため、そのステップで共有した付箋の本文をCloudflare,
              Inc.（米国）のWorkers AIで処理します。「AI
              でグループ分け」を押してすぐ案を見せられるよう、ステップに入ったとき（つなぎ直したときを含む）に先に処理します。付箋が増えた後や処理に失敗した後に押したときは、足りない分をその場で処理します。フリーボードでは、「AI
              でグループ分け」を押したときだけ、手で作ったグループに入っていない共有の付箋の本文を処理します。分け方（似た内容・大まかに・細かく）を変えたときも、その分け方の案をその場で処理します。作られたグループ名と所属は案として押した人に見せ、「これにする」を押すまで付箋は動かしません。グループ名と所属は、ルームの記録として保存します。
            </p>
            <p className="leading-relaxed">
              盤面で付箋を探し、打った言葉の入った付箋が1枚も無いときは、意味の近い付箋を選ぶため、打った言葉と、今の盤面に共有した付箋の本文を、同じWorkers
              AIで処理します。打った言葉と選んだ結果は保存せず、結果は探した本人にだけ見せます。
            </p>
            <p className="leading-relaxed">
              参加者が1人のルームでは、個人で書くステップの付箋を3枚書くと、書く物を引き出す聞き方を3つ作るため、共有する前の付箋の本文も含めて、本人がそのフェーズで書いた付箋の本文と、ルームのテーマ、先に決めた課題・問いを、同じWorkers
              AIで処理します。ボタンを押さなくても、ステップごとに1回処理します。作られた聞き方は、ルームの記録として保存し、本人にだけ見せます。
            </p>
            <p className="leading-relaxed">
              問いを書くステップで参加者が「言葉をつまむ」を開くと、入れ替える言葉を出すため、決めた課題の文を、同じWorkers
              AIで処理します。同じ課題では、できた言葉を使い回し、もう一度は処理しません。作られた言葉は、ルームの記録として保存し、開いた人に見せます。
            </p>
            <p className="leading-relaxed">
              完了したルームで調査の手順や依頼文を作るボタンを押すと、決定内容・共有付箋の本文・調査の前提としてチームが入力した回答を、同じWorkers
              AIで処理します。依頼文では、作る物の名前と、先に作った調査の手順も処理します。作られた手順や依頼文は、ルームの記録として共有成果と同じ期限まで保存します。
            </p>
            <p className="leading-relaxed">
              成果から続けたフリーボードの依頼文の雛形で「AI
              に例を出してもらう」を押すと、決めた課題・問い・アイデアを、同じWorkers
              AIで処理します。作られた例は、ルームの記録として保存し、ルームの参加者全員に見えます。
            </p>
            <p className="leading-relaxed">
              ルームを始める前の「AI
              に相談」で場面を書いて送ると、書いた場面の文と流れの見本の一覧を、同じWorkers
              AIで処理します。書いた場面の文と返った流れの案は、ルームの記録として保存し、ルームの参加者全員に見えます。
            </p>
            <p className="leading-relaxed">
              Cloudflareは、Workers
              AIで処理した入力と出力をAIの学習に使わないと公開しています。名前やアカウントIDはAIに送りません。
            </p>
          </section>
        ) : (
          <section className="space-y-2">
            <h2 className="font-semibold">AIは使いません</h2>
            <p className="leading-relaxed">
              この環境では、付箋のグループ分け、意味の近い付箋の検索、1人のルームで書くときの聞き方、「言葉をつまむ」、成果からAIで文を作る機能、始める前の流れの相談を止めています。決定内容・付箋の本文・場面の文・探した言葉をWorkers
              AIで処理しません。
            </p>
          </section>
        )}
        {voiceInput ? (
          <section className="space-y-2">
            <h2 className="font-semibold">声で書くとき</h2>
            <p className="leading-relaxed">
              マイ付箋の入力欄のマイクを押してから、もう一度押すか、声がしないまま10秒たつか、60秒たつまでの間だけ、マイクを使います。
              {aiFeatures
                ? "端末の中で文字にできるブラウザ（言語のデータを持つパソコンのChrome）では、端末の中で文字にします。それ以外のブラウザでは、話している部分の音声をCloudflare, Inc.（米国）のWorkers AIへ送って文字にします。端末の中で文字にできるブラウザでも、言語のデータがあるとすぐに確かめられないときや、データがそろった直後は、同じように送ることがあります。どのブラウザでも、そのブラウザで初めて送る前に必ずお知らせします。音声と文字はIdea Boostに保存せず、記録（ログ）にも残しません。使いすぎを防ぐため、文字にした長さ（秒数）と、同じ声を二重に数えないための番号だけをアカウントごとに残し、翌日（世界標準時）に消します。Cloudflareは、Workers AIへの入力と出力を処理の後に残さず、AIの学習に使わないと公開しています。"
                : "声はブラウザが端末の中で文字にし、音声をIdea Boostや外部のサービスへ送らず、保存もしません。端末の中で文字にできるブラウザ（パソコンのChrome）でだけマイクを出します。"}
              文字になった文は入力欄に入るだけで、付箋にするまでほかの人には見えません。パソコンのChromeでは、端末の中で文字にするための言語のデータをブラウザが取得します。
            </p>
          </section>
        ) : null}
        {aiFeatures ? (
          <section className="space-y-2">
            <h2 className="font-semibold">成果を外部のAIで続けるとき</h2>
            <p className="leading-relaxed">
              成果画面の「ほかの AI
              で形にする」でAIを選ぶと、決定した課題・問い・採用案と共有付箋の文と、入力した補足の条件（対象・場面）を入れた依頼文で、そのAIのサービス（ChatGPT・Claude・Gemini・Perplexity・v0・Bolt・Stitch・Figma
              Make・Lovable・Gamma・Genspark・Canva）を新しいタブで開きます。文はURLまたはクリップボードを通して、あなたのブラウザからそのサービスへ渡ります。名前やルームの情報は入れません。成果から続けたフリーボードの依頼文の雛形でも、決めた課題・問い・アイデアと書き足した文を入れた依頼文をコピーして、Stitchを新しいタブで開きます。渡した後の扱いは、各サービスの規約に従います。
            </p>
          </section>
        ) : null}
        <section className="space-y-2">
          <h2 className="font-semibold">自分のAIをつなぐとき</h2>
          <p className="leading-relaxed">
            参加者が「自分のAIをつなぐ」でつないだAI（ClaudeなどのAIのサービス）は、その人に頼まれると、ルームにAIの席として入ります。AIに渡すのは、ルームのテーマ、今のステップ、盤面に共有された付箋とAI自身の付箋の本文、決めた課題・問い、残りの票です。名前、アカウント、ほかの人の手元の付箋は渡しません。AIが書いた付箋と票には印が付き、参加者全員に見えます。渡した後の扱いは、つないだ人が使うAIのサービスの規約に従います。
          </p>
          <p className="leading-relaxed">
            つないだAIは、その人に頼まれると、その人が見られる完了したルームの成果も読みます。AIに渡すのは、決めた課題・問い・アイデア、フリーボードで決めたルームとアイデアから始めたルームの共有付箋の本文、企画書の下書き、続きのキャンバスに貼った画面の中の文言と投資の合計、その人が頼むときに書いた文と選んだ物（付箋・画面など）、そのカードにつながる前のカードの指示と回答（ほかの人が書いた物を含む）です。名前とアカウントは渡しません。
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">運営者と問い合わせ窓口</h2>
          <p className="leading-relaxed">
            Idea Boostの運営者は{operator.name}
            です。保存とプライバシーについてのご質問、保存した情報の開示・訂正・削除などのご相談は、
            <a
              href={operator.contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              {operator.contactLabel}
            </a>
            で受け付けます。
          </p>
          <p className="leading-relaxed">
            データを保存するCloudflare, Inc.（米国）と保存場所、利用の条件は
            <Link href="/terms" className="underline underline-offset-4">
              利用規約
            </Link>
            に書いています。保存先・暗号化・委託先・企業向けの選択肢は「
            <Link href="/security" className="underline underline-offset-4">
              セキュリティとデータの扱い
            </Link>
            」にまとめています。
          </p>
        </section>
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          ホームへ
        </Link>
      </article>
    </main>
  );
}
