import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { widths } from "./viewports";

const origin = process.env.STORYBOOK_TEST_URL ?? "http://127.0.0.1:6006";
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
});
describe("共有HUD", () => {
  it.each([1280, 768])(
    "%ipxで発表者・タイマー・操作を重ねずに表示する",
    async (width) => {
      const page = await browser.newPage({ viewport: { width, height: 720 } });
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardlayout--my-sharing-turn&viewMode=story`,
      );
      const speaker = page.getByRole("button", {
        name: "発表者と全体の順番を確認",
      });
      await speaker.waitFor();
      const box = await speaker.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(220);
      const timer = await page.getByTestId("room-timer").boundingBox();
      if (!box || !timer) throw new Error("共有HUDがない");
      const hud = await page.getByTestId("board-control-hud").boundingBox();
      if (!hud) throw new Error("操作HUDがありません");
      expect(timer.y).toBeGreaterThanOrEqual(hud.y + hud.height + 11);
      // 「次の人へ」は「あなたの順番です」の中にまとめ、右上の操作欄やタイマーに重ねない。
      const announcement = page.getByTestId("sharing-current-presenter");
      const next = await announcement
        .getByRole("button", { name: "次の人へ", exact: true })
        .boundingBox();
      if (!next) throw new Error("進行ボタンがない");
      expect(next.x + next.width).toBeLessThan(width);
      const overlaps = (
        a: { x: number; y: number; width: number; height: number },
        b: { x: number; y: number; width: number; height: number },
      ) =>
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height;
      expect(overlaps(next, hud)).toBe(false);
      expect(overlaps(next, timer)).toBe(false);
      await speaker.click();
      expect(await page.getByText("ホスト", { exact: true }).count()).toBe(0);
      await page.close();
    },
  );
  it.each(widths(1280, 768, 390))(
    "%ipxで発表者の接続が切れたら、中央の表示の「パスする」をそのまま押せる",
    async (width) => {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      try {
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardlayout--sharing-presenter-disconnected&viewMode=story`,
        );
        const notice = page.getByTestId("sharing-current-presenter");
        await notice.waitFor();
        expect(await notice.textContent()).toContain(
          "さんの接続が切れています",
        );
        // 押せない層の上に重なる他の表示に遮られず、実際の操作で届くことを確かめる。
        await notice.getByRole("button", { name: /をパスする$/ }).click();
      } finally {
        await page.close();
      }
    },
  );
  it("キーボードで中央の「パスする」を押して送信中に押せなくなり番が移っても、フォーカスを中央の表示に残す", async () => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-sharingannouncement--presenter-disconnected-passed&viewMode=story`,
      );
      const pass = page.getByRole("button", { name: /をパスする$/ });
      await pass.focus();
      const focused = () =>
        page.evaluate(
          () =>
            (document.activeElement as HTMLElement | null)?.dataset.testid ??
            document.activeElement?.tagName,
        );
      await page.keyboard.press("Enter");
      // 送信中に押せなくなったボタンから、ブラウザがフォーカスを外す場面。
      await page.waitForSelector("button[disabled]");
      await page.waitForTimeout(100);
      expect(await focused()).toBe("sharing-current-presenter");
      // 番が移ってボタンが消えた後も残る。
      await page.getByText("さんの順番です").waitFor();
      expect(await focused()).toBe("sharing-current-presenter");
    } finally {
      await page.close();
    }
  });
  it("動きを減らす設定では交代案内を静止表示する", async () => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(
      `${origin}/iframe.html?id=room-roomboardlayout--sharing-transition&viewMode=story`,
    );
    const notice = page
      .getByRole("status")
      .filter({ hasText: "さんの順番です" });
    await notice.waitFor();
    expect(
      await notice.evaluate((element) =>
        [element, ...element.querySelectorAll("*")].map(
          (node) => getComputedStyle(node).animationName,
        ),
      ),
    ).toSatisfy((names: string[]) => names.every((name) => name === "none"));
    expect(await page.getByRole("timer").textContent()).toBe("03:00");
    // 聞く人には、発表者本人の操作の「次の人へ」を出さない。
    expect(
      await page.getByRole("button", { name: "次の人へ", exact: true }).count(),
    ).toBe(0);
    await page.close();
  });
});

describe("共有する人の表示", () => {
  it("名前が1文字・長い・英字・絵文字入りでも、矢印の先から名前の札までの距離が同じ", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-remotecursor--name-lengths&viewMode=story`,
      );
      const cursors = page.locator("[data-testid^='remote-cursor-']");
      await cursors.first().waitFor({ state: "attached" });
      await page.evaluate(() => document.fonts.ready);
      const offsets = await cursors.evaluateAll((elements) =>
        elements.map((element) => {
          const label = element.querySelector("div");
          if (!label) throw new Error("名前の札がない");
          // カーソルの要素は大きさ 0 で、矢印の先の位置にある。
          const tip = element.getBoundingClientRect();
          const rect = label.getBoundingClientRect();
          return {
            x: Math.round(rect.left - tip.left),
            y: Math.round(rect.top - tip.top),
          };
        }),
      );
      expect(offsets).toHaveLength(5);
      for (const offset of offsets) expect(offset).toEqual(offsets[0]);
    } finally {
      await page.close();
    }
  });

  it.each(
    widths(1440, 900, 768, 390).flatMap((width) =>
      [
        "sharing-transition",
        "sharing-active",
        "my-sharing-turn",
        "sharing-presenter-disconnected",
      ]
        // スマホ縦は順番の案内を出さず、発表者の接続が切れたときだけ出す（案 B）。
        .filter(
          (story) => width >= 640 || story === "sharing-presenter-disconnected",
        )
        .map((story) => [width, story] as const),
    ),
  )(
    "%ipxの%sで発表者の案内が現在地・発表者カード・マイ付箋の欄を覆わない",
    async (width, story) => {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      try {
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardlayout--${story}&viewMode=story`,
        );
        const notice = page.getByTestId("sharing-current-presenter");
        await notice.waitFor();
        // スマホ縦の聞く番はマイ付箋の欄を出さない（案 B）。
        const targetTestIds = [
          "board-context-hud",
          "board-control-hud",
          ...(width >= 640 ? ["private-notes-dock"] : []),
        ];
        // 案内の位置は中央のステップの部品と案内の幅から ResizeObserver で決まり、幅は Google Fonts から
        // 文字の範囲ごとに遅れて届く文字で変わる。読み込み中の文字が無くなり、置き直しが反映された
        // 後の描画（2 フレーム後）で、案内と各欄を同じ瞬間に測る。
        await expect
          .poll(
            () =>
              notice.evaluate(
                (element, targetTestIds) =>
                  new Promise<string>((resolve) => {
                    requestAnimationFrame(() =>
                      requestAnimationFrame(() => {
                        if (
                          [...document.fonts].some(
                            (font) => font.status === "loading",
                          )
                        ) {
                          resolve("文字を読み込み中");
                          return;
                        }
                        const box = element.getBoundingClientRect();
                        const overlaps: string[] = [];
                        for (const testId of targetTestIds) {
                          const hud = document
                            .querySelector(`[data-testid="${testId}"]`)
                            ?.getBoundingClientRect();
                          if (!hud) {
                            overlaps.push(`${testId}:missing`);
                            continue;
                          }
                          // 広い画面では左上の現在地カードを出さず、枠だけが高さ 0 で残る（#1680）。
                          if (
                            testId === "board-context-hud" &&
                            hud.height === 0
                          )
                            continue;
                          if (hud.width === 0 || hud.height === 0) {
                            overlaps.push(`${testId}:hidden`);
                            continue;
                          }
                          if (
                            box.left < hud.right &&
                            box.right > hud.left &&
                            box.top < hud.bottom &&
                            box.bottom > hud.top
                          ) {
                            overlaps.push(testId);
                          }
                        }
                        resolve(overlaps.join(","));
                      }),
                    );
                  }),
                targetTestIds,
              ),
            { timeout: 10_000 },
          )
          .toBe("");
      } finally {
        await page.close();
      }
    },
  );

  // 広い画面の案内は、中央の部品と案内の幅からマイ付箋の欄にかからない位置へ置く。案内の文字が
  // 遅れて届いて案内の幅だけが変わったときも置き直す。置き直さないと欄に重なったまま残る
  // （2026-12-06 の develop の Browser で、幅 900 の案内が欄に重なったまま止まった）。
  it("広い画面で案内の幅だけが後から広がっても、マイ付箋の欄にかからない位置へ置き直す", async () => {
    const page = await browser.newPage({
      viewport: { width: 900, height: 900 },
      reducedMotion: "reduce",
    });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-roomboardlayout--sharing-presenter-disconnected&viewMode=story`,
      );
      const notice = page.getByTestId("sharing-current-presenter");
      const dock = page.getByTestId("private-notes-dock");
      await notice.waitFor();
      await dock.waitFor();
      const gap = async () => {
        const [noticeBox, dockBox] = await Promise.all([
          notice.boundingBox(),
          dock.boundingBox(),
        ]);
        if (!noticeBox || !dockBox) throw new Error("案内か欄がない");
        return dockBox.x - (noticeBox.x + noticeBox.width);
      };
      await expect.poll(gap).toBeGreaterThan(0);
      // 文字が届いて案内だけが広がった状態を、字間で作る。広がる量は元の隙間より大きくする。
      const before = await gap();
      await notice.evaluate((element, extra) => {
        const letters = element.textContent?.length ?? 1;
        element.style.letterSpacing = `${(extra * 2) / letters + 1}px`;
      }, before);
      await expect.poll(gap).toBeGreaterThan(0);
    } finally {
      await page.close();
    }
  });

  // スマホ縦では発表者の案内が左上の欄（縦にスクロールする領域）の外に置かれ、切り取られて見えなかった。
  // 見えていることは、祖先の overflow による切り取りも数える IntersectionObserver の割合で測る。
  // 案 B から、スマホ縦で案内を出すのは発表者の接続が切れたとき（パスする）だけ。
  it.each(
    widths(402, 390).map(
      (width) => [width, "sharing-presenter-disconnected"] as const,
    ),
  )(
    "%ipxの%sで発表者の案内が切り取られずに見え、マイ付箋の欄・タイマーに重ならない",
    async (width, story) => {
      const page = await browser.newPage({
        viewport: { width, height: 874 },
        reducedMotion: "reduce",
      });
      try {
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardlayout--${story}&viewMode=story`,
        );
        const notice = page.getByTestId("sharing-current-presenter");
        await notice.waitFor();
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(
            () =>
              notice.evaluate(
                (element) =>
                  new Promise<string>((resolve) => {
                    const observer = new IntersectionObserver((entries) => {
                      observer.disconnect();
                      const ratio = entries[0]?.intersectionRatio ?? 0;
                      if (ratio < 0.99) {
                        resolve(`clipped:${ratio.toFixed(2)}`);
                        return;
                      }
                      const box = element.getBoundingClientRect();
                      const overlaps: string[] = [];
                      for (const testId of [
                        "private-notes-dock",
                        "timer-floating",
                        "board-context-hud",
                        "board-control-hud",
                      ]) {
                        const other = document
                          .querySelector(`[data-testid="${testId}"]`)
                          ?.getBoundingClientRect();
                        if (!other || other.width === 0 || other.height === 0)
                          continue;
                        if (
                          box.left < other.right &&
                          box.right > other.left &&
                          box.top < other.bottom &&
                          box.bottom > other.top
                        )
                          overlaps.push(testId);
                      }
                      resolve(overlaps.join(","));
                    });
                    observer.observe(element);
                  }),
              ),
            { timeout: 10_000 },
          )
          .toBe("");
      } finally {
        await page.close();
      }
    },
  );

  it.each(widths(1440, 1280, 1180, 768))(
    "%ipxの自分の発表中に再接続中になっても、下がったタイマーがマイ付箋の欄に重ならない",
    async (width) => {
      const page = await browser.newPage({
        viewport: { width, height: 800 },
        reducedMotion: "reduce",
      });
      try {
        await page.goto(
          `${origin}/iframe.html?id=room-roomboardlayout--my-sharing-turn-reconnecting&viewMode=story`,
        );
        await page.getByTestId("board-connection-status").waitFor();
        const dock = page.getByTestId("private-notes-dock");
        await dock.waitFor();
        const timer = page.getByTestId("timer-floating");
        await timer.waitFor();
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(async () => {
            const [a, b] = await Promise.all([
              timer.boundingBox(),
              dock.boundingBox(),
            ]);
            if (!a || !b) return "missing";
            // 円の下端にまたがる残り時間の札（10px）までをタイマーとして見る。
            return a.x < b.x + b.width &&
              a.x + a.width > b.x &&
              a.y < b.y + b.height &&
              a.y + a.height + 10 > b.y
              ? `overlap timer=${JSON.stringify(a)} dock=${JSON.stringify(b)}`
              : "separate";
          })
          .toBe("separate");
      } finally {
        await page.close();
      }
    },
  );

  it("人数が多くても今の発表者を枠内に見せ、並びを手で送るスクロール領域にしない", async () => {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    try {
      await page.goto(
        `${origin}/iframe.html?id=room-sharingpresenter--many-presenters&viewMode=story`,
      );
      const order = page.getByTestId("sharing-order");
      await order.waitFor();
      // Web フォントの読込で名前の幅が変わった後も枠内に残ることを確かめる。
      await page.evaluate(() => document.fonts.ready);
      const measure = () =>
        order.evaluate((element) => {
          const style = getComputedStyle(element);
          const box = element.getBoundingClientRect();
          const current = element.querySelector('[data-current="true"]');
          if (!current) throw new Error("今の発表者がない");
          // アバターだけでなく「発表中」と名前のラベルまで枠内に入れる。
          const target = (
            current.parentElement ?? current
          ).getBoundingClientRect();
          return {
            // ボタンの中ではフォーカスを置けないため、axe の scrollable-region-focusable に当たる auto / scroll にしない。
            overflowX: style.overflowX,
            overflows: element.scrollWidth > element.clientWidth,
            currentInside:
              target.left >= box.left - 1 && target.right <= box.right + 1,
          };
        });
      const result = await measure();
      expect(result.overflows).toBe(true);
      expect(["auto", "scroll"]).not.toContain(result.overflowX);
      await expect.poll(async () => (await measure()).currentInside).toBe(true);
      // 画面の回転や縮小で枠が狭くなっても、手で送れない分を寄せ直して見せる。
      await page
        .getByRole("button", { name: "発表者と全体の順番を確認" })
        .evaluate((element) => {
          (element as HTMLElement).style.width = "180px";
        });
      await expect.poll(async () => (await measure()).currentInside).toBe(true);
    } finally {
      await page.close();
    }
  });

  it.each([
    "room-sharingpresenter--ready",
    "room-sharingpresenter--active",
    "room-sharingannouncement--default",
  ])("%sを単体で描画できる", async (id) => {
    const page = await browser.newPage();
    try {
      await page.goto(`${origin}/iframe.html?id=${id}&viewMode=story`);
      if (id.includes("sharingpresenter")) {
        await page
          .getByRole("button", { name: "発表者と全体の順番を確認" })
          .waitFor();
      } else {
        await page.getByRole("status").waitFor();
      }
    } finally {
      await page.close();
    }
  });
});
