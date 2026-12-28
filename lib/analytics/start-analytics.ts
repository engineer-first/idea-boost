import type { PostHog } from "posthog-js";
import { getAnalyticsSettings, isAnalyticsHost } from "./analytics-config";
import { sendHeldEvents } from "./held-events";

let started: Promise<PostHog | null> | undefined;
let markStarted: (posthog: PostHog | null) => void = () => {};
// 始める処理が終わったこと（始まらなかったときも含む）。始める前に起きた操作の計測は、これを待って送る。
const startedSignal = new Promise<PostHog | null>((resolve) => {
  markStarted = resolve;
});

/** 計測を始める処理（startAnalytics）が終わるのを待つ。始まらなかったときは null。 */
export function analyticsStarted(): Promise<PostHog | null> {
  return startedSignal;
}

/**
 * 本番で PostHog のキーが設定されているときだけ、計測を読み込んで始める。管理の画面では始めない。
 * キーが無いビルドでは posthog-js を読み込まない。
 * 何度呼んでも初期化は 1 回で、始めた PostHog（計測しないビルドでは null）を返す。
 */
export function startAnalytics(): Promise<PostHog | null> {
  started ??= start().then((posthog) => {
    markStarted(posthog);
    return posthog;
  });
  return started;
}

async function start(): Promise<PostHog | null> {
  const settings = getAnalyticsSettings({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  });
  if (!settings) return null;
  if (!isAnalyticsHost(globalThis.location?.hostname ?? "")) return null;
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
    // 前のページで、計測の読み込み前に押されたボタンの記録を送る。
    sendHeldEvents(posthog);
    return posthog;
  } catch (error) {
    // 計測の失敗で画面を止めない。
    console.warn("[analytics] failed to start", error);
    return null;
  }
}
