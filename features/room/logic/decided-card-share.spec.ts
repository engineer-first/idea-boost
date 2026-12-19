import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canUseShareSheet,
  decidedCardLink,
  xPostUrl,
} from "./decided-card-share";

afterEach(() => vi.unstubAllGlobals());

describe("decidedCardLink", () => {
  it("行き先ごとの utm を付けたトップのリンクにする", () => {
    expect(decidedCardLink("x", "ja")).toBe(
      "https://ideaboost.dev/?utm_source=x&utm_medium=social&utm_campaign=decided-card",
    );
    expect(decidedCardLink("share-sheet", "en")).toContain(
      "https://ideaboost.dev/en?utm_source=share-sheet",
    );
  });
});

describe("xPostUrl", () => {
  it("文とリンクを X の投稿画面へ渡す", () => {
    const url = new URL(xPostUrl("決まりました", decidedCardLink("x", "ja")));
    expect(url.origin + url.pathname).toBe("https://x.com/intent/post");
    expect(url.searchParams.get("text")).toBe("決まりました");
    expect(url.searchParams.get("url")).toContain("utm_campaign=decided-card");
  });
});

describe("canUseShareSheet", () => {
  const stub = (coarse: boolean, files: boolean) => {
    vi.stubGlobal("navigator", { share: vi.fn(), canShare: () => files });
    vi.stubGlobal("matchMedia", () => ({ matches: coarse }));
  };
  it("指で押す端末で、画像を渡せるときだけ使う", () => {
    stub(true, true);
    expect(canUseShareSheet()).toBe(true);
    stub(true, false);
    expect(canUseShareSheet()).toBe(false);
    stub(false, true);
    expect(canUseShareSheet()).toBe(false);
  });
});
