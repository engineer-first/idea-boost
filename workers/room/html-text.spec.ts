// 画面の HTML から PRD の材料の文言を取り出す（ADR 0066）。悪意ある HTML でも長く止まらない。
import { describe, expect, it } from "vitest";
import { htmlToText } from "./html-text";

describe("htmlToText", () => {
  it("タグ・注記・スクリプト・スタイル・アイコンの文字を外し、文言だけを残す", () => {
    const html = `<!DOCTYPE html><html><head><title>x</title><script>tailwind.config={}</script></head><body><!-- Top --><h1>近くの&amp;バス停</h1><span class="material-symbols-outlined">umbrella</span><p>あと&#52;分</p><style>.a{}</style></body></html>`;
    expect(htmlToText(html)).toBe("近くの&バス停 あと4分");
  });

  it.each([
    ["閉じない < の繰り返し", `<html>x</html>${"<".repeat(500_000)}`],
    ["閉じないアイコンの繰り返し", '<i class="material-icons"'.repeat(20_000)],
    ["閉じない <script の繰り返し", "<script".repeat(70_000)],
    ["閉じない注記の繰り返し", "<!--".repeat(120_000)],
  ])("%s でも、すぐに返す", (_name, html) => {
    const started = performance.now();
    htmlToText(html);
    expect(performance.now() - started).toBeLessThan(500);
  });
  it("小文字にすると長さの変わる文字（İ）の後ろでも、スクリプトの中身を外す", () => {
    expect(
      htmlToText(
        "<p>İ</p><script>tailwind.config={secret:1}</script><h1>本文</h1>",
      ),
    ).toBe("İ 本文");
  });
});
