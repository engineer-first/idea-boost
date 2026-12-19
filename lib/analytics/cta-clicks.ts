import { captureAnalyticsEvent } from "./capture-event";

// LP・解説ページの「アプリへ進む」リンクは server component なので、印（data-analytics-cta）を
// 付けておき、ここで押されたことをまとめて拾う。送るのはページの種類・解説の slug・ボタンの種類だけ。

export type AnalyticsPage =
  | { page: "top" | "about" | "guides" | "video" | "other" }
  | { page: "guide"; guide: string };

export function analyticsPageOf(pathname: string): AnalyticsPage {
  const path = pathname.replace(/^\/en(?=\/|$)/, "").replace(/\/+$/, "");
  if (path === "") return { page: "top" };
  if (path === "/about") return { page: "about" };
  // 動画の紹介から来た人の入口（app/yt）。
  if (path === "/yt") return { page: "video" };
  if (path === "/guides") return { page: "guides" };
  const guide = /^\/guides\/([a-z0-9-]+)$/.exec(path)?.[1];
  if (guide) return { page: "guide", guide };
  return { page: "other" };
}

/** 印の付いたリンクのクリックを数え始める。返り値で止める。 */
export function listenCtaClicks(
  target: Document,
  pathnameOf: () => string = () => window.location.pathname,
): () => void {
  const onClick = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLElement>("[data-analytics-cta]");
    const cta = link?.dataset.analyticsCta;
    if (!cta) return;
    void captureAnalyticsEvent("cta_clicked", {
      cta,
      ...analyticsPageOf(pathnameOf()),
    });
  };
  target.addEventListener("click", onClick, { capture: true });
  return () => target.removeEventListener("click", onClick, { capture: true });
}
