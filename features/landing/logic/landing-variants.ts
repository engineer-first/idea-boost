import {
  LANDING_TEST,
  type LandingVariantId,
  readLandingVariant,
} from "@/contracts/landing-test";

/** LP の 1 画面目の見出しと、その下の一行。今の文言は messages/ja/landing.json の landingCopy。 */
export type LandingHeroCopy = {
  heading: readonly string[];
  /** heading の行の頭にあり、印を引く語。 */
  headingAccent: string;
  subheading: readonly string[];
};

/**
 * A/B テストの変種ごとに、今の LP から替えるもの。空なら今の LP（対照）。
 * コピー以外を比べるときは、ここに項目を足し、LandingView で読む。
 */
export type LandingVariant = { hero?: LandingHeroCopy };

/** contracts/landing-test.ts の変種ごとの中身。変種を足すとここが型で求められる。 */
export const LANDING_VARIANTS: Record<LandingVariantId, LandingVariant> = {
  control: {},
};

/** アプリの Worker が付けた変種（ヘッダーの値）から中身を引く。テスト外・不明なら null（今の LP）。 */
export function getLandingVariant(
  headerValue: string | null,
): LandingVariant | null {
  const id = readLandingVariant(headerValue, LANDING_TEST);
  return id ? LANDING_VARIANTS[id as LandingVariantId] : null;
}
