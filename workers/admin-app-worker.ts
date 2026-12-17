// 管理の Worker（admin.ideaboost.dev）のエントリ（ADR 0071）。
// 公開の Worker（app-worker.ts）と同じ Next.js のビルドを使い、管理の画面だけを返す。
// 手前に Cloudflare Access を置き、ここでも Access の JWT を確かめる（lib/admin-gate.ts）。
// /api は api-worker の管理用の入口（AdminApi）へ service binding で渡す。公開の /api は呼ばない。
//
// 注意: .open-next/worker.js は `npm run build:cf` 時に生成されるため、
// このファイルは workers/tsconfig.json の型検査から除外している。

// @ts-expect-error -- ビルド時生成物のため型解決できない
import nextHandler from "../.open-next/worker.js";
import { type AdminGateEnv, admitOperator } from "./lib/admin-gate";
import { withDocumentLang } from "./lib/document-lang";

type AdminAppWorkerEnv = AdminGateEnv & {
  /** api-worker の AdminApi entrypoint。Next のサーバー側（lib/api-client.ts）もこれを使う。 */
  API_WORKER: { fetch: typeof fetch };
};

export default {
  async fetch(
    request: Request,
    env: AdminAppWorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const admitted = await admitOperator(request, env);
    if (admitted instanceof Response) return admitted;
    if (new URL(admitted.url).pathname.startsWith("/api/"))
      return env.API_WORKER.fetch(admitted);
    return nextHandler.fetch(withDocumentLang(admitted), env, ctx);
  },
};
