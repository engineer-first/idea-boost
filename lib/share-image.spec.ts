// @vitest-environment node
// リンクカードの画像の出し分け（A/B）。貼るリンクの utm_content で画像を選ぶ。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHARE_CARDS, SHARE_IMAGE, shareImageFor } from "./share-image";

describe("リンクカードの画像", () => {
  it("パラメータなしは既定の B の画像を出す", () => {
    expect(SHARE_IMAGE).toEqual({
      url: "/brand/share/b.png",
      width: 1200,
      height: 630,
    });
    expect(shareImageFor(undefined)).toEqual(SHARE_IMAGE);
  });

  it("utm_content=og-d は D の画像、og-b は B の画像を出す", () => {
    expect(shareImageFor("og-d").url).toBe("/brand/share/d.png");
    expect(shareImageFor("og-b").url).toBe("/brand/share/b.png");
  });

  it("一覧にない値・形の違う値・複数の値の先頭以外は既定にする", () => {
    for (const value of ["og-z", "d", "OG-D", "og-d ", "", "og-../ogp"]) {
      expect(shareImageFor(value)).toEqual(SHARE_IMAGE);
    }
    expect(shareImageFor(["og-d", "og-b"]).url).toBe("/brand/share/d.png");
    expect(shareImageFor([])).toEqual(SHARE_IMAGE);
  });

  it("一覧のどの画像も public に置いてある", () => {
    for (const id of Object.keys(SHARE_CARDS)) {
      expect(
        existsSync(
          join(process.cwd(), "public", shareImageFor(`og-${id}`).url),
        ),
      ).toBe(true);
    }
  });
});
