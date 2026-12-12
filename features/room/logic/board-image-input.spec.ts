import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ screensFromZip: vi.fn() }));
vi.mock("./mockup-import", async (original) => ({
  ...(await original<typeof import("./mockup-import")>()),
  screensFromZip: mocks.screensFromZip,
}));

import {
  boardImageSourcesFromClipboard,
  boardImageSourcesFromFiles,
} from "./board-image-input";

function clipboard(
  files: File[],
  data: Record<string, string> = {},
): Pick<DataTransfer, "files" | "getData"> {
  return {
    files: files as unknown as FileList,
    getData: (type: string) => data[type] ?? "",
  };
}
const png = new File([new Uint8Array([0x89, 0x50])], "a.png", {
  type: "image/png",
});
const html = `<!DOCTYPE html><html><body><h1>ログイン</h1><button>送る</button></body></html>`;

describe("boardImageSourcesFromClipboard", () => {
  it("画像があれば画像のカードにする", () => {
    expect(boardImageSourcesFromClipboard(clipboard([png]))).toEqual([
      { kind: "image", blob: png },
    ]);
  });
  it("HTML のコードは要約にしてコードの画面にする", () => {
    const sources = boardImageSourcesFromClipboard(
      clipboard([], { "text/plain": html }),
    );
    expect(sources).toHaveLength(1);
    expect(sources?.[0]).toMatchObject({ kind: "code" });
    const first = sources?.[0];
    if (first?.kind !== "code") throw new Error("コードの画面になっていない");
    const summary = first.summary;
    expect(summary).toContain("ログイン");
    expect(summary).toContain("送る");
    expect(summary).not.toContain("<");
  });
  it("GIF・SVG・AVIF・HEIC の貼り付けも画像のカードにする", () => {
    const files = ["gif", "svg+xml", "avif", "heic"].map(
      (sub) => new File(["x"], "a", { type: `image/${sub}` }),
    );
    expect(boardImageSourcesFromClipboard(clipboard(files))).toEqual(
      files.map((blob) => ({ kind: "image", blob })),
    );
  });
  it("ふつうの文は奪わず、いつもの貼り付けにする（null）", () => {
    expect(
      boardImageSourcesFromClipboard(
        clipboard([], { "text/plain": "メモ <b>強調</b>" }),
      ),
    ).toBeNull();
    // 文をコピーしたときに付く text/html だけでは、コードの画面にしない。
    expect(
      boardImageSourcesFromClipboard(
        clipboard([], { "text/plain": "メモ", "text/html": "<p>メモ</p>" }),
      ),
    ).toBeNull();
  });
});

describe("boardImageSourcesFromFiles", () => {
  it("PNG・JPEG・WebP は画像、Stitch の zip は画面ごとに分け、ほかの形式は断る", async () => {
    const zipped = new File([new Uint8Array([0x50, 0x4b])], "stitch.zip", {
      type: "application/zip",
    });
    const shot = new Blob([new Uint8Array([1])], { type: "image/png" });
    mocks.screensFromZip.mockResolvedValue([
      { title: "home", summary: "見出し: ホーム", image: shot },
      { title: "list", summary: "見出し: 一覧", image: null },
    ]);
    const pdf = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
    const result = await boardImageSourcesFromFiles([png, zipped, pdf]);
    expect(result).toEqual({
      sources: [
        { kind: "image", blob: png },
        { kind: "image", blob: shot },
        { kind: "code", summary: "見出し: 一覧" },
      ],
      rejected: true,
    });
  });
  it.each([
    ["a.gif", "image/gif"],
    ["a.svg", "image/svg+xml"],
    ["a.avif", "image/avif"],
    ["a.heic", "image/heic"],
    ["a.heif", "image/heif"],
  ])("%s は画像として受ける", async (name, type) => {
    const file = new File(["x"], name, { type });
    expect(await boardImageSourcesFromFiles([file])).toEqual({
      sources: [{ kind: "image", blob: file }],
      rejected: false,
    });
  });
  it.each([
    ["IMG_0001.HEIC", "image/heic"],
    ["a.jpg", "image/jpeg"],
    ["a.svg", "image/svg+xml"],
  ])("種類が空の %s は拡張子から形式を決める", async (name, type) => {
    const file = new File(["x"], name, { type: "" });
    const { sources, rejected } = await boardImageSourcesFromFiles([file]);
    expect(rejected).toBe(false);
    const first = sources[0];
    if (first?.kind !== "image") throw new Error("画像になっていない");
    expect(first.blob.type).toBe(type);
    expect(first.blob.size).toBe(1);
  });
  it("PDF・動画は断る", async () => {
    const files = [
      new File(["%PDF"], "a.pdf", { type: "application/pdf" }),
      new File(["x"], "a.mp4", { type: "video/mp4" }),
    ];
    expect(await boardImageSourcesFromFiles(files)).toEqual({
      sources: [],
      rejected: true,
    });
  });
  it("読めない zip は断る", async () => {
    mocks.screensFromZip.mockRejectedValue(new Error("unreadable"));
    const broken = new File([new Uint8Array([1])], "x.zip", { type: "" });
    expect(await boardImageSourcesFromFiles([broken])).toEqual({
      sources: [],
      rejected: true,
    });
  });
});
