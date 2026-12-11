import { afterPageLoad } from "./lib/analytics/after-page-load";
import { listenCtaClicks } from "./lib/analytics/cta-clicks";
import { startAnalytics } from "./lib/analytics/start-analytics";

async function enableMocking() {
  if (process.env.NODE_ENV !== "development") return;
  if (process.env.NEXT_PUBLIC_USE_MSW !== "true") return;
  try {
    const { startMockWorker } = await import("./app/mocks/browser");
    await startMockWorker({
      onUnhandledFrame: "warn",
      quiet: true,
    });
  } catch (error) {
    console.error("[MSW] Failed to start the mock service worker:", error);
  }
}

void enableMocking();

// 計測は最初の表示が終わってから読み込む（posthog-js は圧縮後でも 100 KB を超えるため）。
afterPageLoad(document, window, () => void startAnalytics());
// LP・解説ページの「アプリへ進む」リンクが押されたかを数える（計測しないビルドでは送らない）。
listenCtaClicks(document);
