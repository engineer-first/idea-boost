import { afterPageLoad } from "./lib/analytics/after-page-load";
import { listenCtaClicks } from "./lib/analytics/cta-clicks";
import { startAnalytics } from "./lib/analytics/start-analytics";
import { listenClientErrors } from "./lib/client-errors/report-client-error";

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

// 画面を描く前から例外を拾う（本番だけ送る。docs/loop/production-watch.md）。
listenClientErrors(window);
void enableMocking();

// 計測は最初の表示が終わってから読み込む（posthog-js は圧縮後でも 100 KB を超えるため）。
// 回線が遅く load がなかなか来ない人も数えるよう、3 秒たったら load を待たずに始める（始めるのは 1 回だけ）。
// 計測が始まる前に押されたリンクは、始まってから送る。その前にページごと離れたら次のページが送る（held-events.ts）。
afterPageLoad(document, window, () => void startAnalytics());
setTimeout(() => void startAnalytics(), 3000);
// LP・解説ページの「アプリへ進む」リンクが押されたかを数える（計測しないビルドでは送らない）。
listenCtaClicks(document);
