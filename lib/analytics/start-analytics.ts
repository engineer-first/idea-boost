import type { PostHog } from "posthog-js";
import { getAnalyticsSettings } from "./analytics-config";

let started: Promise<PostHog | null> | undefined;

/**
 * 本番で PostHog のキーが設定されているときだけ、計測を読み込んで始める。
 * キーが無いビルドでは posthog-js を読み込まない。
 * 何度呼んでも初期化は 1 回で、始めた PostHog（計測しないビルドでは null）を返す。
 */
export function startAnalytics(): Promise<PostHog | null> {
  started ??= start();
  return started;
}

async function start(): Promise<PostHog | null> {
  const settings = getAnalyticsSettings({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  });
  if (!settings) return null;
  try {
    const [
      { default: posthog },
      { getPosthogOptions },
      { landingTestProperties },
    ] = await Promise.all([
      import("posthog-js"),
      import("./posthog-options"),
      import("./landing-test-properties"),
    ]);
    posthog.init(settings.key, {
      ...getPosthogOptions(settings.host),
      // LP の A/B テストで見せた変種を、最初の $pageview から全イベントに載せる（loaded は最初の $pageview より先に呼ばれる）。
      loaded: (instance) =>
        instance.register(landingTestProperties(document.cookie)),
    });
    return posthog;
  } catch (error) {
    // 計測の失敗で画面を止めない。
    console.warn("[analytics] failed to start", error);
    return null;
  }
}
