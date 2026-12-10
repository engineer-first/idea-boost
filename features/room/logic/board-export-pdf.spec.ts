import { describe, expect, it } from "vitest";
import { buildImagePdf } from "./board-export-pdf";

const decoder = new TextDecoder("latin1");

describe("buildImagePdf", () => {
  it("JPEG の区画を 1 ページに並べ、xref の位置が各オブジェクトの先頭を指す PDF を作る", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const bytes = buildImagePdf({
      page: { width: 750, height: 375 },
      images: [
        {
          jpeg,
          pixelWidth: 2000,
          pixelHeight: 1000,
          x: 0,
          y: 0,
          width: 750,
          height: 375,
        },
        {
          jpeg,
          pixelWidth: 10,
          pixelHeight: 10,
          x: 100,
          y: 50,
          width: 30,
          height: 20,
        },
      ],
    });
    const text = decoder.decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 750 375]");
    expect(text).toContain("/Width 2000 /Height 1000");
    expect(text).toContain("/Filter /DCTDecode");
    // PDF は左下が原点なので、上から 50 の区画は下から 375-50-20=305 に置く。
    expect(text).toContain("30 0 0 20 100 305 cm");

    const startxref = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    const offsets = [
      ...text.slice(startxref).matchAll(/^(\d{10}) 00000 n/gm),
    ].map((match) => Number(match[1]));
    expect(offsets.length).toBeGreaterThanOrEqual(5);
    offsets.forEach((offset, index) => {
      expect(text.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
  });
});
