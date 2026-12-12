import Link from "next/link";
import type { ReactNode } from "react";
import { SITE_OPERATOR, type SiteOperator } from "@/features/landing";
import { TERMS_UPDATED_AT } from "./terms-updated-at";

function Article({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${year}年${month}月${day}日`;
}

const privacyLink = (
  <Link href="/privacy" className="underline underline-offset-4">
    保存とプライバシーについて
  </Link>
);

export function TermsView({
  operator = SITE_OPERATOR,
}: {
  // 専用環境では導入企業の運営者名と窓口に差し替える（OPERATOR_NAME など）。
  operator?: SiteOperator;
}) {
  return (
    <main className="flex-1 overflow-y-auto bg-muted/30 p-6">
      <article className="mx-auto max-w-2xl space-y-8 rounded-lg border bg-card p-6 sm:p-10">
        <header className="space-y-3">
          <p className="text-sm text-muted-foreground">Idea Boost</p>
          <h1 className="text-2xl font-semibold">利用規約</h1>
          <p className="leading-relaxed">
            この規約は、{operator.name}
            （以下「運営者」）が提供するアイデア出しのWebサービス「Idea
            Boost」（ideaboost.dev。以下「本サービス」）を使うときの条件を定めます。本サービスを使った時点で、この規約と「
            {privacyLink}」に同意したものとします。
          </p>
          <p className="text-sm text-muted-foreground">
            制定日：{formatDate(TERMS_UPDATED_AT)}
          </p>
        </header>

        <Article title="第1条 運営者と問い合わせ窓口">
          <p className="leading-relaxed">
            運営者は{operator.name}
            です。本サービスと、この規約・保存とプライバシーについてのお問い合わせは、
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
        </Article>

        <Article title="第2条 料金">
          <p className="leading-relaxed">
            本サービスは無料で使えます。有料の機能を設ける場合は、始める前に本サービス上で知らせ、利用者が申し込んだときだけ料金がかかるようにします。通信料は利用者の負担です。
          </p>
        </Article>

        <Article title="第3条 ログイン">
          <p className="leading-relaxed">
            本サービスは、Googleアカウントでのログインか、名前を入れるだけのゲストで使えます。Googleでログインすると、本人の確認と表示のため、Googleから受け取る名前・メールアドレス・アカウントの識別子と、仲間に表示される名前を保存します。ゲストでは、仲間に表示される名前を保存します。Googleのログインの情報は、利用者がアカウントを削除するまで保存します。ゲストの情報は、最後に使ってから8日で自動で削除します。利用者は、ログイン中のメニューの「アカウントを削除」からいつでもアカウントを削除できます。
          </p>
          <p className="leading-relaxed">
            ログインに使うアカウントやブラウザは、利用者が自分で管理してください。第三者に使わせないでください。
          </p>
        </Article>

        <Article title="第4条 入力した内容の扱い">
          <p className="leading-relaxed">
            付箋・決定内容・意見など、利用者が本サービスに入力した内容の権利は、入力した利用者（またはその権利を持つ人）に残ります。運営者は、本サービスを提供するために必要な範囲で入力した内容を保存し、複製し、ルームの参加者に表示できるものとします。また、本サービスを改善するために、共有した内容（共有成果）と意見を閲覧・分析できるものとします。利用者はこれらを許諾します。共有していないメモや個人別の投票先は、運営者の閲覧・分析の対象にしません。
          </p>
          <p className="leading-relaxed">
            権限を持つ運営者が、保存期間内のすべてのルームの共有成果を閲覧し、外部のツール（AIを含む）で分析することがあります。共有した内容は自動で匿名化されません。氏名・連絡先などの個人情報や、勤務先などの機密情報は書かないでください。
          </p>
          <p className="leading-relaxed">
            利用者は、入力する内容について必要な権利を持っていること、第三者の権利を侵害しないことを保証します。
          </p>
        </Article>

        <Article title="第5条 保存期間と削除">
          <p className="leading-relaxed">
            完了したルームの共有成果は初回完了から180日間、未完了のルームの共有成果は最後の利用から180日間保存し、期限を過ぎると自動で削除します。送られた意見は送信から30日間保存し、期限後に削除します。削除した内容は戻せません。残したい成果は、期限までに利用者がテキスト保存・コピーしてください。保存する項目と期限の詳しい決まりは「
            {privacyLink}」のとおりです。
          </p>
        </Article>

        <Article title="第6条 利用状況の計測">
          <p className="leading-relaxed">
            紹介の仕方を改善するため、閲覧した画面のパス・流入元・ブラウザの種類などを、名前やメール、付箋の本文を含めずに、PostHog,
            Inc.（米国）の計測サービス「PostHog」へ送ります。Do Not
            Trackを有効にしたブラウザからは送りません。送る項目は「
            {privacyLink}」に書いています。
          </p>
        </Article>

        <Article title="第7条 外国にある事業者の利用とデータの保存場所">
          <p className="leading-relaxed">
            本サービスは、Cloudflare, Inc.（米国）のサービス（Cloudflare
            Workers・Durable Objects・D1・Workers
            AI）の上で動いています。ログインの情報、ルームの内容、共有成果、意見は、Cloudflareの設備に保存し、処理します。新しく作るルームは日本に近い地域に置くようCloudflareに希望を渡していますが、保存する国・地域を保証する指定ではないため、日本国内に限らず、どの国のデータセンターに保存されるかを特定できません。課題を整理するステップでは、似た付箋のグループを作るため、そのステップで共有した付箋の本文をCloudflareのWorkers
            AIで処理し、作られたグループ名と所属をルームの記録として保存します。完了したルームで利用者が調査の手順や依頼文を作るボタンを押したときは、決定内容・共有付箋の本文・調査の前提としてチームが入力した回答を同じWorkers
            AIで処理し、作られた手順や依頼文をルームの記録として保存します。前条の計測の記録は、PostHog,
            Inc.の米国のサーバーに保存します。問い合わせ窓口のGoogleフォームに書いた内容は、Google
            LLC（米国）のサービスに保存します。
          </p>
          <p className="leading-relaxed">
            保存先・暗号化・委託先の詳しい内容は「
            <Link href="/security" className="underline underline-offset-4">
              セキュリティとデータの扱い
            </Link>
            」に書いています。
          </p>
          <p className="leading-relaxed">
            米国には、日本の個人情報保護法に当たる包括的な連邦法はなく、州の法律と分野ごとの法律で個人情報を保護しています。
          </p>
        </Article>

        <Article title="第8条 禁止事項">
          <p className="leading-relaxed">
            利用者は、次のことをしてはいけません。
          </p>
          <ul className="list-disc space-y-1 pl-6 leading-relaxed">
            <li>法令や公序良俗に反すること、犯罪につながること</li>
            <li>
              他人の個人情報、他社の機密情報、他人の著作権・肖像権などを侵害する内容を書くこと
            </li>
            <li>他の利用者や第三者への嫌がらせ、差別、誹謗中傷、なりすまし</li>
            <li>
              招待されていないルームへ入ろうとすること、招待コードを推測して試すこと
            </li>
            <li>
              本サービスやそのサーバーに過度な負荷をかけること、不正に操作すること、脆弱性を悪用すること
            </li>
            <li>
              自動化した手段で大量にルームを作る・付箋を送るなど、通常の利用を超えて使うこと
            </li>
            <li>ほかの利用者への宣伝・勧誘を目的として本サービスを使うこと</li>
            <li>そのほか、運営者が不適切と判断すること</li>
          </ul>
          <p className="leading-relaxed">
            運営者は、これらに当たると判断した場合、事前に知らせずに、内容の削除、ルームの閉鎖、利用の停止をすることがあります。
          </p>
        </Article>

        <Article title="第9条 サービスの変更・停止・終了">
          <p className="leading-relaxed">
            運営者は、本サービスの内容を変えたり、保守や障害のために一時的に止めたり、本サービスを終えたりすることがあります。終える場合は、できる限り事前に本サービス上で知らせます。
          </p>
        </Article>

        <Article title="第10条 免責">
          <p className="leading-relaxed">
            本サービスは現状のまま提供します。運営者は、本サービスに不具合や中断がないこと、特定の目的に合うこと、作ったアイデアや成果が役に立つこと、入力した内容が失われないことを保証しません。
          </p>
          <p className="leading-relaxed">
            運営者は、本サービスの利用によって利用者に生じた損害について、運営者の故意または重大な過失による場合を除き、責任を負いません。消費者契約法が適用される場合など、この免責が法律上認められない場合は、その範囲で適用しません。利用者どうし、または利用者と第三者との間で起きた争いは、当事者の間で解決してください。
          </p>
        </Article>

        <Article title="第11条 規約の変更">
          <p className="leading-relaxed">
            運営者は、必要に応じてこの規約を変えることがあります。変える場合は、変えた内容と効力が生じる日を、本サービス上に前もって示します。その日以降に本サービスを使った場合、変えた後の規約に同意したものとします。
          </p>
        </Article>

        <Article title="第12条 準拠法">
          <p className="leading-relaxed">
            この規約は日本法に従って解釈します。
          </p>
        </Article>

        <Link
          href="/"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          トップへ
        </Link>
      </article>
    </main>
  );
}
