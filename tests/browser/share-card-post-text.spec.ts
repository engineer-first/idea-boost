import { chromium } from "playwright";
import { expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";

// 共有カードの投稿文は、スマホ縦（幅360）で本文が2行に折り返すと、3行目のリンクが
// 2行分の高さの欄の下で半分に切れていた。投稿文の全行を欄の内側に見せる。
it.each(widths(360, 768, 1280))(
  "共有カードの投稿文が%ipxで欄の内側に全行収まる",
  async (width) => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.goto(
        `${origin}/iframe.html?id=room-sharecarddialog--default&viewMode=story`,
      );
      const postText = page.getByRole("textbox", { name: "投稿文" });
      await postText.waitFor();
      await expect.poll(() => postText.inputValue()).toContain("?ref=card");
      const { scrollHeight, clientHeight } = await postText.evaluate(
        (element) => ({
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
        }),
      );
      expect(scrollHeight).toBeLessThanOrEqual(clientHeight);
    } finally {
      await browser.close();
    }
  },
);
