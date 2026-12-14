import {
  LANDING_TEST,
  type LandingTest,
  readLandingTestCookie,
} from "@/contracts/landing-test";

/**
 * LP の A/B テストで見せた変種（アプリの Worker が Cookie で覚えたもの）を、
 * 計測の全イベントに載せる super property にする。LP を見ていない人には何も載せない。
 */
export function landingTestProperties(
  cookie: string,
  test: LandingTest = LANDING_TEST,
): Record<string, string> {
  const variant = readLandingTestCookie(cookie, test);
  return variant ? { lp_test: test.id, lp_variant: variant } : {};
}
