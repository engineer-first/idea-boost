// 文言に無い文字（付箋の本文など）を描く Google Fonts の Noto Sans JP は、文字ごとの @font-face が
// 約 100 KB あり、最初の表示を止める CSS になる。ログインしていない人には load の後に読む。
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// 設定のモックの呼び出しはテストごとに消えるので、モジュールを読んだときの引数を残す。
const fontOptions = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("next/font/google", () => ({
  Noto_Sans_JP: (options: Record<string, unknown>) => {
    fontOptions.push(options);
    return {
      style: { fontFamily: "'Noto Sans JP', 'Noto Sans JP Fallback'" },
    };
  },
}));
vi.mock("next/dynamic", async () => {
  const module = await import("./noto-sans-jp-font");
  return { default: () => module.default };
});

import { FONTS_DEFERRED_CLASS, FONTS_READY_STORAGE_KEY } from "./fonts-ready";
import { FullNotoFont } from "./full-noto-font";

afterEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => "complete",
  });
});

function fontVariable(): string | undefined {
  return document.querySelector("style")?.textContent ?? undefined;
}

it("swap の可変 Noto を先読みせずに読み、--font-noto-sans-jp に渡す", () => {
  render(<FullNotoFont afterLoad={false} />);
  expect(fontOptions).toEqual([
    expect.objectContaining({ display: "swap", preload: false }),
  ]);
  expect(fontOptions[0]).not.toHaveProperty("weight");
  expect(fontVariable()).toBe(
    ":root{--font-noto-sans-jp:'Noto Sans JP', 'Noto Sans JP Fallback'}",
  );
});

it("afterLoad のときは、load が来るまで読まない", () => {
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => "interactive",
  });
  render(<FullNotoFont afterLoad />);
  expect(fontVariable()).toBeUndefined();
  act(() => {
    window.dispatchEvent(new Event("load"));
  });
  expect(fontVariable()).toContain("--font-noto-sans-jp");
});

it("文言用の Noto を一度読み終えた人には、load を待たずに読む", () => {
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => "interactive",
  });
  localStorage.setItem(FONTS_READY_STORAGE_KEY, "1");
  render(<FullNotoFont afterLoad />);
  expect(fontVariable()).toContain("--font-noto-sans-jp");
});

it("load の前にログインして afterLoad でなくなったら、load を待たずに読む", () => {
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => "interactive",
  });
  const { rerender } = render(<FullNotoFont afterLoad />);
  expect(fontVariable()).toBeUndefined();
  rerender(<FullNotoFont afterLoad={false} />);
  expect(fontVariable()).toContain("--font-noto-sans-jp");

  // 読み直さずにログアウトしても、読んだフォントを外さない。
  rerender(<FullNotoFont afterLoad />);
  expect(fontVariable()).toContain("--font-noto-sans-jp");
});

it("読み込みの後に読み直さずログアウトして公開ページへ移っても、代わりの書体のままにしない", () => {
  const { rerender } = render(<FullNotoFont afterLoad={false} />);
  // 公開ページの layout が、読み込みを待つ印を html に付け直す。待つスクリプトはもう動かない。
  document.documentElement.classList.add(FONTS_DEFERRED_CLASS);
  rerender(<FullNotoFont afterLoad />);
  expect(document.documentElement).not.toHaveClass(FONTS_DEFERRED_CLASS);
});

it("公開ページの読み込みの途中では、代わりの書体の印を外さない", () => {
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => "interactive",
  });
  document.documentElement.classList.add(FONTS_DEFERRED_CLASS);
  render(<FullNotoFont afterLoad />);
  expect(document.documentElement).toHaveClass(FONTS_DEFERRED_CLASS);
});

it("読み込みの途中でログアウトしても、読み込みの後に代わりの書体の印を外す", () => {
  let readyState = "interactive";
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => readyState,
  });
  const { rerender } = render(<FullNotoFont afterLoad={false} />);
  document.documentElement.classList.add(FONTS_DEFERRED_CLASS);
  rerender(<FullNotoFont afterLoad />);
  expect(document.documentElement).toHaveClass(FONTS_DEFERRED_CLASS);
  readyState = "complete";
  act(() => {
    window.dispatchEvent(new Event("load"));
  });
  expect(document.documentElement).not.toHaveClass(FONTS_DEFERRED_CLASS);
});
