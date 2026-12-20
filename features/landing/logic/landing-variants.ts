import {
  LANDING_FROM_VIDEO,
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
export type LandingVariant = {
  hero?: LandingHeroCopy;
  /** 1 画面目の付箋の代わりに、「今すぐ試す」と「1人でデモを見る」を出す。 */
  videoEntry?: boolean;
};

/** YouTube から来た人のトップ。A/B テストの変種ではなく、見出しは今の LP のまま。 */
const FROM_VIDEO: LandingVariant = { videoEntry: true };

/** contracts/landing-test.ts の変種ごとの中身。変種を足すとここが型で求められる。 */
export const LANDING_VARIANTS: Record<LandingVariantId, LandingVariant> = {
  control: {},
  /** 見比べの c1。カードの B と同じ言葉で、困っている場面を見出しに。 */
  meeting: {
    hero: {
      heading: ["アイデアが出ない", "会議に。"],
      headingAccent: "アイデアが出ない",
      subheading: [
        "困りごとを問いに変えて付箋を出し、",
        "票を見ずにひとつに決める。",
      ],
    },
  },
  /** 見比べの c5。自分の AI も参加者として付箋を書き、票を入れられる（ADR 0055）。 */
  "ai-together": {
    hero: {
      heading: ["AI と人で、", "アイデアを出し合う。"],
      headingAccent: "アイデアを出し合う。",
      subheading: [
        "あなたの AI も参加者になって、",
        "付箋を書き、票を入れる。",
      ],
    },
  },
  /** オーナーの案「デザインスプリントをアプリで。」。型を進行役なしで回せることを言う。 */
  "design-sprint": {
    hero: {
      // スマホ（390px）でも 1 行目が折れないよう、助詞と読点を付けない（「を、」だけが次の行に落ちるため）。
      heading: ["デザインスプリント", "アプリでやろう。"],
      headingAccent: "アプリでやろう。",
      subheading: ["困りごとから一案に決めるまでを、", "進行役なしで回す。"],
    },
  },
};

/** アプリの Worker が付けた値（A/B テストの変種か、YouTube から来た印）から中身を引く。テスト外・不明なら null（今の LP）。 */
export function getLandingVariant(
  headerValue: string | null,
): LandingVariant | null {
  if (headerValue === LANDING_FROM_VIDEO) return FROM_VIDEO;
  const id = readLandingVariant(headerValue, LANDING_TEST);
  return id ? LANDING_VARIANTS[id as LandingVariantId] : null;
}
