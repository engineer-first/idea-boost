import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arrangeCards, createCardSetPng } from "./card-set-image";
import { CERTIFICATE_SIZE, type CertificateContent } from "./certificate-image";
import {
  DECIDED_CARD_GEOMETRY,
  type DecidedCardContent,
} from "./decided-card-image";

const CERTIFICATE: CertificateContent = {
  label: "アイデア出し",
  title: "やりきった！",
  kind: "証明書",
  meta: ["4人", "付箋3枚", "2026.12.23"],
  noteColors: ["#FFE86D", "#86B4F9", "#FDC8CE"],
};
const IDEA: DecidedCardContent = {
  idea: "失敗メモ帳",
  theme: "迷わない仕組み",
  meta: ["4人"],
  color: "#86B4F9",
  stamp: "決定",
};

// jsdom は Canvas を描けないので、描いた文字と画像の大きさだけを記録する。
let drawn: string[] = [];
let sizes: { width: number; height: number }[] = [];
beforeEach(() => {
  drawn = [];
  sizes = [];
  const gradient = { addColorStop: () => {} };
  const context = new Proxy({} as Record<string, unknown>, {
    get(target, name: string) {
      if (name in target) return target[name];
      if (name.startsWith("create")) return () => gradient;
      if (name === "measureText")
        return (text: string) => ({ width: text.length * 8 });
      if (name === "fillText" || name === "strokeText")
        return (text: string) => drawn.push(text);
      return () => {};
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as null,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
  ) {
    sizes.push({ width: this.width, height: this.height });
    callback(new Blob(["png"], { type: "image/png" }));
  });
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { ready: Promise.resolve() },
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "fonts");
});

describe("createCardSetPng", () => {
  it("証明書だけの画像に描く文字は、決めた文言・人数・枚数・日付・サイト名だけにする", async () => {
    for (const shape of ["landscape", "portrait"] as const) {
      drawn = [];
      await createCardSetPng({ certificate: CERTIFICATE, idea: null }, shape);
      expect(new Set(drawn)).toEqual(
        new Set([
          "Idea Boost",
          "証明書",
          "アイデア出し",
          "やりきった！",
          "4人   付箋3枚   2026.12.23",
          "ideaboost.dev",
        ]),
      );
    }
    expect(sizes).toEqual([
      { width: 1080, height: 1350 },
      { width: 1080, height: 1350 },
    ]);
  });

  it("アイデアも選んだときは、証明書とアイデアのカードを 1 枚の画像に並べる", async () => {
    await createCardSetPng(
      { certificate: CERTIFICATE, idea: IDEA },
      "landscape",
    );
    expect(drawn).toContain("やりきった！");
    expect(drawn.join("")).toContain("失敗メモ帳");
    expect(sizes).toEqual([{ width: 1200, height: 675 }]);
  });
});

describe("arrangeCards", () => {
  it.each([
    ["PC", { width: 960, height: 560 }, "landscape"],
    ["スマホ", { width: 370, height: 590 }, "portrait"],
    ["低いスマホ", { width: 370, height: 300 }, "portrait"],
  ] as const)(
    "%s の枠で、2 枚を重ねず枠からはみ出させない",
    (_, box, shape) => {
      const placed = arrangeCards(box, shape, 1.2);
      const edges = (
        size: { width: number; height: number },
        at: { x: number; y: number },
      ) => ({
        left: at.x - (size.width * placed.scale) / 2,
        right: at.x + (size.width * placed.scale) / 2,
        top: at.y - (size.height * placed.scale) / 2,
        bottom: at.y + (size.height * placed.scale) / 2,
      });
      const certificate = edges(CERTIFICATE_SIZE, placed.certificate);
      const idea = edges(DECIDED_CARD_GEOMETRY[shape], placed.idea);
      for (const card of [certificate, idea]) {
        expect(card.left).toBeGreaterThanOrEqual(-box.width / 2 - 0.01);
        expect(card.right).toBeLessThanOrEqual(box.width / 2 + 0.01);
        expect(card.top).toBeGreaterThanOrEqual(-box.height / 2 - 0.01);
        expect(card.bottom).toBeLessThanOrEqual(box.height / 2 + 0.01);
      }
      expect(
        certificate.right < idea.left || certificate.bottom < idea.top,
      ).toBe(true);
    },
  );
});
