// LP（/・/en・/yt）のどの場面まで見られたかを、場面が画面に入ったときに 1 度ずつ数える。
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("./capture-event", () => ({ captureAnalyticsEvent }));

import { observeLandingSections } from "./landing-sections";

type Entry = { target: Element; isIntersecting: boolean };
let observers: {
  callback: (entries: Entry[]) => void;
  observed: Element[];
  options?: IntersectionObserverInit;
  disconnected: boolean;
}[] = [];

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      record: (typeof observers)[number];
      constructor(
        callback: (entries: Entry[]) => void,
        options?: IntersectionObserverInit,
      ) {
        this.record = { callback, observed: [], options, disconnected: false };
        observers.push(this.record);
      }
      observe(element: Element) {
        this.record.observed.push(element);
      }
      unobserve(element: Element) {
        this.record.observed = this.record.observed.filter(
          (e) => e !== element,
        );
      }
      disconnect() {
        this.record.disconnected = true;
      }
    },
  );
  document.body.innerHTML = `
    <section data-analytics-section="hero"></section>
    <section data-analytics-section="motto"></section>
    <section></section>`;
});

afterEach(() => {
  vi.unstubAllGlobals();
  captureAnalyticsEvent.mockClear();
  document.body.innerHTML = "";
});

it("印の付いた場面だけを見張り、画面に入ったら場面の種類とページの種類を 1 度だけ送る", () => {
  observeLandingSections(document, "/en");
  const [observer] = observers;
  expect(observer.observed).toHaveLength(2);
  const hero = document.querySelector('[data-analytics-section="hero"]');
  if (!hero) throw new Error("hero が無い");
  observer.callback([{ target: hero, isIntersecting: true }]);
  observer.callback([{ target: hero, isIntersecting: true }]);
  expect(captureAnalyticsEvent).toHaveBeenCalledTimes(1);
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("landing_section_viewed", {
    section: "hero",
    page: "top",
  });
  expect(observer.observed).toHaveLength(1);
});

it("画面に入っていない知らせでは送らない", () => {
  observeLandingSections(document, "/yt");
  const motto = document.querySelector('[data-analytics-section="motto"]');
  if (!motto) throw new Error("motto が無い");
  observers[0].callback([{ target: motto, isIntersecting: false }]);
  expect(captureAnalyticsEvent).not.toHaveBeenCalled();
});

it("止めると見張りをやめる", () => {
  const stop = observeLandingSections(document, "/");
  stop();
  expect(observers[0].disconnected).toBe(true);
});
