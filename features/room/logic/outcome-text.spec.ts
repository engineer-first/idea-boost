import { describe, expect, it } from "vitest";
import { formatOutcomeText } from "./outcome-text";

describe("formatOutcomeText", () => {
  it("3つの決定だけを見出しと出力日、追記欄付きで出力する", () => {
    const result = formatOutcomeText(
      { issue: "課題\n2行目", hmw: "問い", idea: "採用案" },
      new Date("2026-10-01T03:00:00+09:00"),
    );
    expect(result).toContain("1. 決定した課題\n課題\n2行目");
    expect(result).toContain("2. 決定した問い\n問い");
    expect(result).toContain("3. 採用したアイデア\n採用案");
    expect(result).toContain("出力日:");
    expect(result).toContain("次に試すこと\n");
    expect(result).not.toContain("決定日時");
  });

  it("1 人で決めた成果は、見出しで「チーム」と言わない", () => {
    const result = formatOutcomeText(
      { issue: "課題", hmw: "問い", idea: "採用案", solo: true },
      new Date("2026-10-01T03:00:00+09:00"),
    );
    expect(result.split("\n")[0]).toBe("決めた成果");
    expect(
      formatOutcomeText(
        { issue: "課題", hmw: "問い", idea: "採用案", solo: true },
        new Date("2026-10-01T03:00:00+09:00"),
        "en",
      ).split("\n")[0],
    ).toBe("Results");
  });

  it("決めていない課題・問い（フリーボードから決めた部屋）は、見出しごと出さない", () => {
    const result = formatOutcomeText(
      { issue: null, hmw: null, idea: "採用案" },
      new Date("2026-10-01T03:00:00+09:00"),
    );
    expect(result).not.toContain("決定した課題");
    expect(result).not.toContain("決定した問い");
    expect(result).toContain("3. 採用したアイデア\n採用案");
  });

  it("次の一歩が無いときは、次に試すことを空の追記欄のまま出す", () => {
    const outcome = { issue: "課題", hmw: "問い", idea: "採用案" };
    const exportedAt = new Date("2026-10-01T03:00:00+09:00");
    expect(formatOutcomeText(outcome, exportedAt, "ja", [])).toBe(
      formatOutcomeText(outcome, exportedAt),
    );
    expect(
      formatOutcomeText(outcome, exportedAt).endsWith("次に試すこと\n\n"),
    ).toBe(true);
  });

  it("渡された次の一歩の行を、次に試すことの下に1行ずつ出す", () => {
    const result = formatOutcomeText(
      { issue: "課題", hmw: "問い", idea: "採用案" },
      new Date("2026-10-01T03:00:00+09:00"),
      "ja",
      ["・山田が聞く（まだ）", "・佐藤が作る（やった）"],
    );
    expect(result).toContain(
      "次に試すこと\n・山田が聞く（まだ）\n・佐藤が作る（やった）\n",
    );
  });

  it("英語では出力日ラベルも英語で出力する", () => {
    const result = formatOutcomeText(
      { issue: "Challenge", hmw: "Question", idea: "Idea" },
      new Date("2026-10-01T03:00:00+09:00"),
      "en",
    );
    expect(result).toContain("Team results");
    expect(result).toContain("Exported:");
    expect(result).toContain("1. Selected challenge\nChallenge");
    expect(result).toContain("2. Selected question\nQuestion");
    expect(result).toContain("3. Selected idea\nIdea");
    expect(result).toContain("What to try next");
    expect(result).not.toContain("出力日:");
    expect(result).not.toContain("チームで決めた成果");
  });
});
