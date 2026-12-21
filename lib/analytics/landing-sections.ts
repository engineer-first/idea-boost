import { captureAnalyticsEvent } from "./capture-event";
import { analyticsPageOf } from "./cta-clicks";

// LP の節は印（data-analytics-section）を付けておき、ここで画面に入ったかを数える。
// LP は main の中でスクロールするので、$pageleave のスクロールの深さは使えない（docs/operations/analytics.md）。
// 送るのは場面の種類とページの種類だけ。見た目と動きは変えない。

/** 場面の上の端が画面の上半分まで来たら「見た」とする（下の端にのぞいただけでは数えない）。 */
const VIEWED_ROOT_MARGIN = "0px 0px -50% 0px";

/** 印の付いた場面を見張り、画面に入った場面を表示ごとに 1 度ずつ数える。返り値で止める。 */
export function observeLandingSections(
  root: ParentNode,
  pathname: string,
): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const page = analyticsPageOf(pathname);
  // unobserve の前にたまった知らせが続けて届いても、2 度数えない。
  const counted = new WeakSet<Element>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || counted.has(entry.target)) continue;
        counted.add(entry.target);
        const section = (entry.target as HTMLElement).dataset.analyticsSection;
        observer.unobserve(entry.target);
        if (!section) continue;
        void captureAnalyticsEvent("landing_section_viewed", {
          section,
          ...page,
        });
      }
    },
    { rootMargin: VIEWED_ROOT_MARGIN },
  );
  for (const element of root.querySelectorAll("[data-analytics-section]"))
    observer.observe(element);
  return () => observer.disconnect();
}
