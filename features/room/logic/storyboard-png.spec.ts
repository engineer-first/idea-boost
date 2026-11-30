import { afterEach, expect, it, vi } from "vitest";
import { createStoryboardPng, storyboardColumns } from "./storyboard-png";

/** jsdom は Canvas を描画できないため、描いた文字だけを記録する 2D コンテキストに差し替える。 */
function stubCanvas(): { texts: string[]; sizes: [number, number][] } {
  const texts: string[] = [];
  const sizes: [number, number][] = [];
  const context = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "top",
    measureText: (text: string) => ({ width: text.length * 20 }),
    fillText: (text: string) => texts.push(text),
    scale: () => {},
    fillRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    fill: () => {},
    stroke: () => {},
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      sizes.push([this.width, this.height]);
      return context as unknown as CanvasRenderingContext2D;
    } as unknown as HTMLCanvasElement["getContext"],
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (callback) => callback(new Blob(["png"], { type: "image/png" })),
  );
  return { texts, sizes };
}

afterEach(() => vi.restoreAllMocks());

it("6 コマは 3 列、7〜8 コマは 4 列に並べる", () => {
  expect(storyboardColumns(6)).toBe(3);
  expect(storyboardColumns(7)).toBe(4);
  expect(storyboardColumns(8)).toBe(4);
});

it("見出しとコマの番号・本文を描き、書いた人や ID は入れない", async () => {
  const { texts } = stubCanvas();
  const blob = await createStoryboardPng({
    title: "ストーリーボード：勉強マッチ",
    panels: [
      "図書館に一人でいる",
      "",
      "掲示で知る",
      "一緒に勉強",
      "終わる",
      "約束する",
    ],
    panelLabel: (n) => `${n} コマ目`,
  });
  expect(blob.type).toBe("image/png");
  expect(texts).toContain("ストーリーボード：勉強マッチ");
  expect(texts).toContain("1 コマ目");
  expect(texts).toContain("6 コマ目");
  expect(texts).toContain("図書館に一人でいる");
  expect(texts.join("")).toContain("Idea Boost");
});

it("コマに入らない長い文は「…」で終える", async () => {
  const { texts } = stubCanvas();
  await createStoryboardPng({
    title: "t",
    panels: Array.from({ length: 6 }, () => "あ".repeat(200)),
    panelLabel: (n) => `${n}`,
  });
  expect(texts.some((text) => text.endsWith("…"))).toBe(true);
});
