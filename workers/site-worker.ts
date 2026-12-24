// ideaboost.dev の入口の Worker（ADR 0073）。
// 画面を描くアプリの Worker は大きく（14 MB）、しばらく呼ばれていないと起動に 0.3〜1 秒かかる。
// 初めて来た人の公開ページは、公開の前に描いておいた HTML をここから返し、アプリの Worker を起こさない。
// JS・CSS・画像は、この Worker のコードを動かさずに assets が直接返す。
// それ以外（ログイン中の人・アプリの画面・Server Action など）は、届いた要求をそのままアプリの Worker へ渡す。
// 小さく保つため、zod や Next.js につながる import を足さない。
import { assignLandingVariant, withSetCookie } from "./lib/landing-test";
import { PRERENDERED_DIR, prerenderedFileFor } from "./lib/prerendered-page";

type SiteWorkerEnv = {
  APP_WORKER: { fetch: typeof fetch };
  ASSETS: { fetch: typeof fetch };
};

/** Next.js が返す見出しと同じにし、ブラウザや共有プロキシには保存させない（ログイン中の人に LP が返るため）。 */
const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
  vary: "rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch",
  "x-ideaboost-cache": "PRERENDERED",
};

export default {
  async fetch(request: Request, env: SiteWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(`${PRERENDERED_DIR}/`))
      return new Response("Not Found", { status: 404 });
    const assigned = assignLandingVariant(request);
    const file = prerenderedFileFor(assigned.request);
    if (file) {
      const page = await env.ASSETS.fetch(new URL(file, url).toString());
      // 描いた HTML が無いとき（増やした直後の変種など）は、今までどおりアプリの Worker が描く。
      if (page.status === 200)
        return withSetCookie(
          new Response(request.method === "HEAD" ? null : page.body, {
            headers: PAGE_HEADERS,
          }),
          assigned.setCookie,
        );
    }
    return env.APP_WORKER.fetch(request);
  },
};
