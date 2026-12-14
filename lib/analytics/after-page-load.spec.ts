// 計測（posthog-js）は、ページの読み込みが終わってから取りに行く。最初の表示と帯域を取り合わないため。
import { expect, it, vi } from "vitest";
import { afterPageLoad } from "./after-page-load";

function fakeDocument(readyState: DocumentReadyState) {
  const target = new EventTarget();
  return Object.assign(target, { readyState });
}

it("読み込みの途中なら、load が来るまで始めない", () => {
  const run = vi.fn();
  const doc = fakeDocument("interactive");
  const win = new EventTarget();
  afterPageLoad(doc, win, run);
  expect(run).not.toHaveBeenCalled();
  win.dispatchEvent(new Event("load"));
  expect(run).toHaveBeenCalledTimes(1);
  win.dispatchEvent(new Event("load"));
  expect(run).toHaveBeenCalledTimes(1);
});

it("読み込みが終わっていれば、すぐ始める", () => {
  const run = vi.fn();
  afterPageLoad(fakeDocument("complete"), new EventTarget(), run);
  expect(run).toHaveBeenCalledTimes(1);
});

it("取りやめると、load が来ても始めない", () => {
  const run = vi.fn();
  const win = new EventTarget();
  const cancel = afterPageLoad(fakeDocument("loading"), win, run);
  cancel();
  win.dispatchEvent(new Event("load"));
  expect(run).not.toHaveBeenCalled();
});
