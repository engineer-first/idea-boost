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
  it("画面の HTML は、そのまま描く画面にする", () => {
    expect(
      boardImageSourcesFromClipboard(clipboard([], { "text/plain": html })),
    ).toEqual([{ kind: "html", html }]);
  });
  it("Stitch の Code to Clipboard（番号の注記の後に画面ごとの HTML が続く）は、画面ごとに分ける", () => {
    // 本文の中の注記（<!-- Top Header -->）は消さない。
    const first = `<!DOCTYPE html><html lang="ja"><head><title>一覧</title></head><body><!-- Top Header --><h1>一覧</h1><!-- List --><p>停留所</p></body></html>`;
    const second = `<!DOCTYPE html><html lang="ja"><body><h1>詳細</h1></body></html>`;
    const copied = `<!-- 1. 一覧 -->\n${first}\n\n<!-- 2. 詳細 -->\n${second}\n`;
    const sources = boardImageSourcesFromClipboard(
      clipboard([], { "text/plain": copied }),
    );
    if (!Array.isArray(sources)) throw new Error("画面になっていない");
    expect(sources.map((source) => source.kind)).toEqual(["html", "html"]);
    const htmls = sources.map((source) =>
      source.kind === "html" ? source.html.trim() : "",
    );
    expect(htmls).toEqual([first, second]);
  });
  it.each([
    ["長い空白の後の文字", `<html>${" ".repeat(400_000)}x`],
    ["閉じない注記の繰り返し", `<html>${"<!--".repeat(100_000)}`],
  ])("%s でも、すぐに分ける", (_name, text) => {
    const started = performance.now();
    boardImageSourcesFromClipboard(clipboard([], { "text/plain": text }));
    expect(performance.now() - started).toBeLessThan(500);
  });
  it("Figma 用のコピーは置かず、Figma の形と分かるようにする", () => {
    const figma =
      '<meta charset="utf-8"><div><span data-metadata="<!--(figmeta)eyJ9(/figmeta)-->"></span><span data-buffer="<!--(figma)Zmln(/figma)-->"></span></div>';
    expect(
      boardImageSourcesFromClipboard(clipboard([], { "text/html": figma })),
    ).toBe("figma");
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
      { title: "detail", summary: "見出し: 詳細", image: shot, html },
      {
        title: "design_system",
        summary: "短く切った文",
        image: null,
        document: "# デザイン\n全文",
      },
    ]);
    const pdf = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
    const result = await boardImageSourcesFromFiles([png, zipped, pdf]);
    expect(result).toEqual({
      sources: [
        { kind: "image", blob: png },
        { kind: "image", blob: shot },
        { kind: "code", summary: "見出し: 一覧" },
        // HTML のある画面は、画像があっても HTML を描く。デザインの文書は全文を持つ。
        { kind: "html", html },
        { kind: "code", summary: "# デザイン\n全文" },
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
