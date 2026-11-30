// 専用環境の IP 許可リスト（IP_ALLOWLIST）。アプリの Worker（画面・/api の転送）と
// api-worker（workers.dev から直接届く分を含む）の両方の入口で使う。
// 接続元は Cloudflare が付ける CF-Connecting-IP だけを見る（利用者が書き換えられる
// X-Forwarded-For 等は見ない）。
import {
  isIpAllowed,
  readAccessControls,
} from "../../contracts/access-controls";

const REASON =
  "Idea Boost は、許可されたネットワーク（社内ネットワークや VPN など）からだけ使えるように設定されています。";
const MESSAGE = `このネットワークからは利用できません。${REASON}`;
const HINT =
  "社内ネットワークや VPN につないでから、もう一度開いてください。それでも開けないときは、社内の管理者に問い合わせてください。";

function wantsJson(request: Request): boolean {
  return new URL(request.url).pathname.startsWith("/api/");
}

export function ipDeniedResponse(request: Request): Response {
  const headers = { "Cache-Control": "no-store" };
  if (wantsJson(request))
    return Response.json(
      { error: MESSAGE, reason: "ip_not_allowed" },
      { status: 403, headers },
    );
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>このネットワークからは利用できません | Idea Boost</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;background:#f7f7f5;color:#1f1f1f;font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;line-height:1.7}
main{max-width:28rem;background:#fff;border:1px solid #e4e4e0;border-radius:12px;padding:24px}
h1{font-size:1.25rem;margin:0 0 12px}
p{margin:0 0 8px;color:#4a4a46}
</style>
</head>
<body>
<main>
<h1>このネットワークからは利用できません</h1>
<p>${REASON}</p>
<p>${HINT}</p>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 403,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

// 許可外なら拒否の Response、通してよければ null を返す。
// edge: インターネットから届く入口。接続元が分からなければ止める。
// internal: api-worker。インターネットからのリクエストには Cloudflare が必ず
// CF-Connecting-IP を付けるため、無いものはアプリの Worker（入口で確認済み）からの
// サービスバインディングとして通す。
export function rejectDisallowedIp(
  request: Request,
  env: object,
  entry: "edge" | "internal",
): Response | null {
  const { ipAllowlist } = readAccessControls(env);
  const ip = request.headers.get("CF-Connecting-IP");
  if (entry === "internal" && ip === null) return null;
  if (isIpAllowed(ipAllowlist, ip)) return null;
  return ipDeniedResponse(request);
}
