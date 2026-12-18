// 本番用のカスタム Worker エントリ。
// /api/* をサービスバインディング経由で api-worker へ転送し、
// それ以外を OpenNext が生成した Next.js ハンドラへ渡す。
// これによりブラウザからは同一オリジンの /api/... で api-worker
// （WebSocket を含む）へ到達でき、Cookie がそのまま流れる。
// ideaboost.dev では、ブラウザからの /api は api-worker がゾーンの経路で直接受ける（ADR 0067）。
// ここの転送は、経路が無い間と、経路を持たない入口（専用環境・workers.dev・手元の確認）で働く。
// /api の入口で確かめたいことは、ここではなく api-worker に置く。
//
// 注意: .open-next/worker.js は `npm run build:cf` 時に生成されるため、
// このファイルは workers/tsconfig.json の型検査から除外している
// （wrangler が bundle 時に解決する）。

// @ts-expect-error -- ビルド時生成物のため型解決できない
import nextHandler from "../.open-next/worker.js";
import { isClosedOnPublic } from "./lib/admin-surface";
import { withDocumentLang } from "./lib/document-lang";
import { rejectDisallowedIp } from "./lib/ip-allowlist";
import { assignLandingVariant, withSetCookie } from "./lib/landing-test";
import { servePublicPage } from "./lib/public-page-cache";

type AppWorkerEnv = {
  API_WORKER: { fetch: typeof fetch };
  /** デプロイの版。公開ページのキャッシュのキーに入れ、デプロイで入れ替える。 */
  CF_VERSION_METADATA?: { id: string };
  /** 管理のオリジン。ある環境では管理の画面と API を存在しない道として閉じる（ADR 0071）。 */
  ADMIN_ORIGIN?: string;
};

export default {
  async fetch(
    request: Request,
    env: AppWorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    // 専用環境の IP 許可リスト。画面・/api・WebSocket のすべてをここで先に止める。
    const denied = rejectDisallowedIp(request, env, "edge");
    if (denied) return denied;
    const url = new URL(request.url);
    // 管理の画面と API は admin.ideaboost.dev（Access の内側）だけで開く。
    if (isClosedOnPublic(url.pathname, env.ADMIN_ORIGIN))
      return new Response("Not Found", {
        status: 404,
        headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
      });
    // 自分の AI からつなぐ OAuth のメタデータ（RFC 8414・9728）も api-worker が返す。
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/.well-known/oauth-")
    ) {
      return env.API_WORKER.fetch(request);
    }
    // LP の A/B テストの変種を決める（クローラーには付けない）。キャッシュのキーにも入る。
    const assigned = assignLandingVariant(request);
    // ログインしていない閲覧者の公開ページだけ、CDN のキャッシュから返す。
    // 文書の言語（html lang）はパスで決まるので、キャッシュのキーに入れなくてよい。
    const response = await servePublicPage(
      assigned.request,
      env.CF_VERSION_METADATA?.id,
      ctx,
      (forwarded) => nextHandler.fetch(withDocumentLang(forwarded), env, ctx),
    );
    // Set-Cookie はキャッシュに保存した後で足す（保存する写しに載せない）。
    return withSetCookie(response, assigned.setCookie);
  },
};
