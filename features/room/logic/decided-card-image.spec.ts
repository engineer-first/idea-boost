import { describe, expect, it } from "vitest";
import { pickMosaicNotes, wrapWords } from "./decided-card-image";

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

describe("pickMosaicNotes", () => {
  const notes = (count: number, decided: number) =>
    Array.from({ length: count }, (_, index) => ({
      color: "#FFE86D",
      decided: index === decided,
    }));

  it("入りきらない枚数でも、決めた 1 枚を必ず残す", () => {
    const picked = pickMosaicNotes(notes(80, 70));
    expect(picked).toHaveLength(30);
    expect(picked.filter((note) => note.decided)).toHaveLength(1);
  });

  it("入る枚数ならそのまま並べる", () => {
    expect(pickMosaicNotes(notes(5, 2))).toHaveLength(5);
  });
});
