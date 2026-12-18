/**
 * SNS・チャットに URL を貼ったときのリンクカードの画像（public/brand/share/）。
 * どのページも既定（SHARE_IMAGE）を出し、トップ（/）と解説（/guides・/en/guides の一覧と各記事）は貼るリンクの `utm_content=og-<id>` で画像を選ぶ。
 * X などはカードを URL ごとに 1 回取って覚えるので、訪問者ごとではなく貼るリンクで分けて比べる。
 * 次のカードを比べるときは、public/brand/share/<id>.png を置き、SHARE_CARDS に 1 行足す（docs/operations/analytics.md）。
 * 相対パスは root layout の metadataBase で絶対 URL になる。
 */
export const SHARE_CARDS = {
  /** 2026-12-14〜 「アイデアが出ない会議に。」ばらばらの付箋が一案に決まる */
  b: "/brand/share/b.png",
  /** 2026-12-14〜 「ネタが出ないチームへ。」決まった付箋をキャラクターが喜ぶ */
  d: "/brand/share/d.png",
} as const;

type ShareCardId = keyof typeof SHARE_CARDS;

const DEFAULT_SHARE_CARD: ShareCardId = "b";

export type ShareImage = { url: string; width: 1200; height: 630 };

function imageOf(id: ShareCardId): ShareImage {
  return { url: SHARE_CARDS[id], width: 1200, height: 630 };
}

export const SHARE_IMAGE: ShareImage = imageOf(DEFAULT_SHARE_CARD);

/** `utm_content` の値（`og-<id>`）からカードの画像を選ぶ。一覧にない値は既定にする。 */
export function shareImageFor(
  utmContent: string | string[] | undefined,
): ShareImage {
  const value = Array.isArray(utmContent) ? utmContent[0] : utmContent;
  const id = value?.startsWith("og-") ? value.slice(3) : undefined;
  return id !== undefined && Object.hasOwn(SHARE_CARDS, id)
    ? imageOf(id as ShareCardId)
    : SHARE_IMAGE;
}
