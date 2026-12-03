import { afterEach, describe, expect, it, vi } from "vitest";
import { createOutcomePng } from "./outcome-png";

type FillTextCall = { text: string; x: number; y: number; font: string };

/**
 * jsdom は Canvas を描画できないため、描いた文字と位置だけを記録する
 * 2D コンテキストに差し替える。
 */
function stubCanvas(): {
  fillTextCalls: FillTextCall[];
  shapeBottom: () => number;
  filledShapes: { top: number; bottom: number }[];
  cssHeight: () => number;
} {
  const fillTextCalls: FillTextCall[] = [];
  const filledShapes: { top: number; bottom: number }[] = [];
  let shapeBottom = 0;
  let path: number[] = [];
  let lastCanvas: HTMLCanvasElement | null = null;
  let scale = 1;

  const context = {
    font: "",
    fillStyle: "",
    textAlign: "left",
    textBaseline: "top",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    measureText: (text: string) => ({ width: text.length * 8 }),
    fillText(text: string, x: number, y: number) {
      fillTextCalls.push({ text, x, y, font: this.font });
    },
    scale: (x: number) => {
      scale = x;
    },
    save: () => {},
    restore: () => {},
    beginPath: () => {
      path = [];
    },
    moveTo: (_x: number, y: number) => {
      path.push(y);
    },
    lineTo: (_x: number, y: number) => {
      shapeBottom = Math.max(shapeBottom, y);
      path.push(y);
    },
    quadraticCurveTo: () => {},
    closePath: () => {},
    fill: () => {
      filledShapes.push({ top: Math.min(...path), bottom: Math.max(...path) });
    },
    fillRect: () => {},
  };

  let lastHeight = 0;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      lastCanvas = this;
      return context as unknown as CanvasRenderingContext2D;
    } as unknown as HTMLCanvasElement["getContext"],
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
  ) {
    lastHeight = this.height;
    callback(new Blob(["png"], { type: "image/png" }));
  });

  return {
    fillTextCalls,
    shapeBottom: () => shapeBottom,
    filledShapes,
    cssHeight: () => (lastCanvas ? lastHeight / scale : 0),
  };
}

describe("createOutcomePng", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("成果の付箋より下、画像の下端にアプリ名とURLを12pxで描く", async () => {
    const canvas = stubCanvas();

    await createOutcomePng(
      { issue: "課題の本文", hmw: "問いの本文", idea: "アイデアの本文" },
      "ja",
    );

    const brand = canvas.fillTextCalls.find(
      (call) => call.text === "Idea Boost ideaboost.dev",
    );
    expect(brand).toBeDefined();
    expect(brand?.font).toMatch(/\b12px\b/);

    const ideaBody = canvas.fillTextCalls.find(
      (call) => call.text === "アイデアの本文",
    );
    const lowestNoteTextY = Math.max(
      ...canvas.fillTextCalls
        .filter((call) => call !== brand)
        .map((call) => call.y),
    );
    expect(ideaBody).toBeDefined();
    expect(brand?.y).toBeGreaterThan(lowestNoteTextY);
    expect(brand?.y).toBeGreaterThan(canvas.shapeBottom());
    expect(brand?.y).toBeLessThan(canvas.cssHeight());
  });

  it("英語表示では、見出しと3枚の付箋の見出しを英語で描く", async () => {
    const canvas = stubCanvas();

    await createOutcomePng(
      { issue: "課題の本文", hmw: "問いの本文", idea: "アイデアの本文" },
      "en",
    );

    const texts = canvas.fillTextCalls.map((call) => call.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Team results",
        "1. Selected challenge",
        "2. Selected question",
        "3. Selected idea",
      ]),
    );
    expect(texts).not.toContain("チームで決めた成果");
    expect(texts.join("\n")).not.toMatch(/決定した|採用した/);
  });

  it("日本語表示では、これまでどおり日本語の見出しで描く", async () => {
    const canvas = stubCanvas();

    await createOutcomePng({ issue: "課題", hmw: "問い", idea: "案" }, "ja");

    const texts = canvas.fillTextCalls.map((call) => call.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        "チームで決めた成果",
        "1. 決定した課題",
        "2. 決定した問い",
        "3. 採用したアイデア",
      ]),
    );
  });

  it("本文の行数が付箋ごとに違っても、3枚の付箋の上端と下端をそろえて描く", async () => {
    const canvas = stubCanvas();

    // 英語表示の見出しは1行に収まり、本文の短い1枚目だけが低くなっていた。
    await createOutcomePng(
      {
        issue: "短い課題",
        hmw: "問いの本文がとても長く、付箋の中で何行にも折り返される。".repeat(
          4,
        ),
        idea: "アイデアの本文も長めに書いて、2行以上に折り返す。".repeat(2),
      },
      "en",
    );

    expect(canvas.filledShapes).toHaveLength(3);
    const [first, ...rest] = canvas.filledShapes;
    for (const shape of rest) {
      expect(shape.top).toBe(first?.top);
      expect(shape.bottom).toBe(first?.bottom);
    }
  });
});
