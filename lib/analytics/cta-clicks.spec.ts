// LP・解説ページの「アプリへ進む」リンクは、印の付いたものだけ、どのページのどのボタンかを数える。
import { afterEach, describe, expect, it, vi } from "vitest";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("./capture-event", () => ({ captureAnalyticsEvent }));

import { analyticsPageOf, listenCtaClicks } from "./cta-clicks";

afterEach(() => {
  captureAnalyticsEvent.mockClear();
  document.body.innerHTML = "";
});

describe("analyticsPageOf", () => {
  it.each([
    ["/", { page: "top" }],
    ["/en", { page: "top" }],
    ["/about", { page: "about" }],
    ["/en/about", { page: "about" }],
    ["/guides", { page: "guides" }],
    ["/en/guides/", { page: "guides" }],
    ["/guides/crazy-8s", { page: "guide", guide: "crazy-8s" }],
    ["/en/guides/how-might-we", { page: "guide", guide: "how-might-we" }],
    ["/yt", { page: "video" }],
    ["/home", { page: "other" }],
  ])("%s", (pathname, expected) => {
    expect(analyticsPageOf(pathname)).toEqual(expected);
  });
});

describe("listenCtaClicks", () => {
  it("印の付いたリンクを押すと、ページとボタンの種類を送る。印の無いリンクは数えない", () => {
    document.body.innerHTML = `
      <a href="/home" data-analytics-cta="hero"><span>はじめる</span></a>
      <a href="/privacy">プライバシー</a>`;
    const stop = listenCtaClicks(document, () => "/guides/crazy-8s");
    document
      .querySelector("span")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document
      .querySelector('a[href="/privacy"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(1);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("cta_clicked", {
      cta: "hero",
      page: "guide",
      guide: "crazy-8s",
    });
    stop();
    document
      .querySelector("a")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(1);
  });
});
