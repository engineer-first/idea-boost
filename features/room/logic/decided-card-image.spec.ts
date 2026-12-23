import { describe, expect, it } from "vitest";
import { stampColor, wrapWords } from "./decided-card-image";

// 1 文字を 10 として測る。
const context = {
  measureText: (text: string) => ({ width: Array.from(text).length * 10 }),
} as Pick<CanvasRenderingContext2D, "measureText">;

describe("wrapWords", () => {
  it("言葉の途中で折らず、句読点を行の頭に置かない", () => {
    const lines = wrapWords(context, "先輩のメモ、入学ガイド。", 50);
    expect(lines.join("")).toBe("先輩のメモ、入学ガイド。");
    for (const line of lines) {
      expect(line).not.toMatch(/^[、。]/);
      expect(line).not.toMatch(/^イド/);
    }
  });

  it("助詞だけを次の行の頭に送らない", () => {
    const lines = wrapWords(context, "参加歓迎の人をマップに表示", 50);
    for (const line of lines) expect(line).not.toMatch(/^[のをに]/);
  });

  it("かぎ括弧を行の終わりに残さず、送りがなを切り離さない", () => {
    const lines = wrapWords(context, "棚から取るだけの「置きランチ」", 110);
    expect(lines).toEqual(["棚から取るだけの", "「置きランチ」"]);
  });

  it("幅より長い 1 語は字で折り、どの行も幅に収める", () => {
    const lines = wrapWords(context, "Supercalifragilistic", 60);
    expect(lines.join("")).toBe("Supercalifragilistic");
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(6);
  });
});

describe("stampColor", () => {
  it("青が沈む付箋の色では濃い紺にし、読める色では青のままにする", () => {
    expect(stampColor("#FFE86D")).toBe("#035EDE");
    expect(stampColor("#DAEBFE")).toBe("#035EDE");
    expect(stampColor("#86B4F9")).toBe("#1E3A8A");
    expect(stampColor("#B8ACFB")).toBe("#1E3A8A");
  });
});
