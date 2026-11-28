// IndexNow の鍵ファイル（scripts/indexnow.mts が keyLocation で示す）。
// 鍵は秘密ではないので Actions variables の INDEXNOW_KEY に置き、next.config.ts の env でビルド時に埋め込む。
export const dynamic = "force-static";

export function GET(): Response {
  const key = process.env.INDEXNOW_KEY?.trim();
  if (!key) return new Response(null, { status: 404 });
  return new Response(key, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
