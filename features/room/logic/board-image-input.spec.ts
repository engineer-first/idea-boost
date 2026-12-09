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
    const svg = new File(["<svg/>"], "a.svg", { type: "image/svg+xml" });
    const result = await boardImageSourcesFromFiles([png, zipped, svg]);
    expect(result).toEqual({
      sources: [
        { kind: "image", blob: png },
        { kind: "image", blob: shot },
        { kind: "code", summary: "見出し: 一覧" },
      ],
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
