/**
 * LP（/）の A/B テスト。アプリの Worker が訪問者ごとに変種を決めて Cookie で覚え、
 * 画面（Next.js）へはヘッダーで、計測（ブラウザ）へは Cookie で同じ変種を渡す。
 * サーバーで描き分けるので、読み込み後に文字が入れ替わらない。
 * 検索エンジン・AI のクローラーには変種を付けず、今の LP（対照）を返す（workers/lib/landing-test.ts）。
 *
 * 新しいテストを始めるときは、variants に変種の名前を足し、
 * features/landing/logic/landing-variants.ts にその中身を書く。別のテストに替えるときは id も替える
 * （前のテストの Cookie を持つ人は選び直す）。使い方と集計は docs/operations/analytics.md。
 * 変種は同じ割合で出す。負けた挑戦者は variants から消すだけで外れ、その人たちは対照に戻る。
 */
export type LandingTest = {
  /** テストの名前。Cookie と計測に載る。英小文字・数字・ハイフン。 */
  id: string;
  /** 先頭が対照（今の LP）。2 つ以上のときだけテストを走らせ、同じ割合で出す。 */
  variants: readonly [string, ...string[]];
};

export const LANDING_TEST = {
  id: "hero-copy-1",
  // 2026-12-14〜 対照と、オーナーが見比べで選んだ挑戦者 3 つ（中身は landing-variants.ts）。
  variants: ["control", "meeting", "ai-together", "design-sprint"],
} as const satisfies LandingTest;

export type LandingVariantId = (typeof LANDING_TEST.variants)[number];

/** 変種を覚える Cookie。ブラウザの計測が読むので HttpOnly にしない。 */
export const LANDING_TEST_COOKIE = "ib_lp";

/** アプリの Worker が Next.js へ渡す、この要求で見せる変種。 */
export const LANDING_VARIANT_HEADER = "x-ideaboost-lp-variant";

/**
 * 上のヘッダーに変種の代わりに入れる、YouTube から来た人の印。A/B テストには入れず、
 * 1 画面目の入口だけを替える（features/landing/logic/landing-variants.ts）。
 */
export const LANDING_FROM_VIDEO = "from-video";

export function isLandingTestRunning(test: LandingTest): boolean {
  return test.variants.length >= 2;
}

/** random は 0 以上 1 未満。変種を同じ割合で選ぶ。 */
export function pickLandingVariant(test: LandingTest, random: number): string {
  const index = Math.min(
    Math.floor(random * test.variants.length),
    test.variants.length - 1,
  );
  return test.variants[index];
}

export function landingTestCookieValue(
  test: LandingTest,
  variant: string,
): string {
  return `${test.id}.${variant}`;
}

/** 走っているテストの変種なら、その名前を返す。 */
export function readLandingVariant(
  value: string | null | undefined,
  test: LandingTest,
): string | null {
  if (!isLandingTestRunning(test) || !value) return null;
  return test.variants.includes(value) ? value : null;
}

/** Cookie ヘッダーから、今のテストで覚えた変種の名前を、一覧と照らさずに取り出す。 */
function rememberedName(
  cookie: string | null,
  test: LandingTest,
): string | null {
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [name, value] = part.trim().split("=", 2);
    if (name !== LANDING_TEST_COOKIE || value === undefined) continue;
    const prefix = `${test.id}.`;
    return value.startsWith(prefix) ? value.slice(prefix.length) : null;
  }
  return null;
}

/** Cookie ヘッダー（document.cookie と同じ形）から、今のテストで覚えた変種を読む。 */
export function readLandingTestCookie(
  cookie: string | null,
  test: LandingTest,
): string | null {
  return readLandingVariant(rememberedName(cookie, test), test);
}

/**
 * 今のテストで、途中で一覧から外した変種を覚えている Cookie か。
 * 外した変種の人は対照に戻す（残りの挑戦者に混ぜない）。
 */
export function isRetiredLandingVariantCookie(
  cookie: string | null,
  test: LandingTest,
): boolean {
  const name = rememberedName(cookie, test);
  return name !== null && readLandingVariant(name, test) === null;
}
