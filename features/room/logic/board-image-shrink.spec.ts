import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BOARD_IMAGE_MAX_BYTES } from "@/contracts/board-image";
import { shrinkBoardImage } from "./board-image-shrink";

let bitmap: { width: number; height: number; close: () => void };
let encoded: number[];
const drawn: { width: number; height: number }[] = [];
beforeEach(() => {
  drawn.length = 0;
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => bitmap),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return {
        fillRect: vi.fn(),
        drawImage: () => drawn.push({ width: this.width, height: this.height }),
        set fillStyle(_: string) {},
      } as unknown as CanvasRenderingContext2D;
    } as never,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (callback, type) => {
      const size = encoded.shift() ?? 10;
      callback(new Blob([new Uint8Array(size)], { type: type ?? "image/png" }));
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("小さい画像はそのまま送る", async () => {
  bitmap = { width: 800, height: 600, close: vi.fn() };
  const original = new Blob([new Uint8Array(100)], { type: "image/png" });
  expect(await shrinkBoardImage(original)).toEqual({
    blob: original,
    width: 800,
    height: 600,
  });
});

it("長い辺が 1600 を超える画像は縮め、上限に収まるまで画質を下げる", async () => {
  bitmap = { width: 3200, height: 1000, close: vi.fn() };
  encoded = [BOARD_IMAGE_MAX_BYTES + 1, 1000];
  const result = await shrinkBoardImage(
    new Blob([new Uint8Array(10)], { type: "image/png" }),
  );
  expect(drawn[0]).toEqual({ width: 1600, height: 500 });
  expect(result).toMatchObject({ width: 1600, height: 500 });
  expect(result?.blob.size).toBe(1000);
  expect(result?.blob.type).toBe("image/webp");
});

it("大きすぎるままなら null", async () => {
  bitmap = { width: 1600, height: 1600, close: vi.fn() };
  encoded = Array(20).fill(BOARD_IMAGE_MAX_BYTES + 1);
  expect(
    await shrinkBoardImage(
      new Blob([new Uint8Array(BOARD_IMAGE_MAX_BYTES + 1)], {
        type: "image/png",
      }),
    ),
  ).toBeNull();
});

it("読めない画像は null", async () => {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => {
      throw new Error("broken");
    }),
  );
  expect(
    await shrinkBoardImage(
      new Blob([new Uint8Array(1)], { type: "image/png" }),
    ),
  ).toBeNull();
});
