import { describe, expect, it } from "vitest";
import { nextStepFixture } from "@/contracts/outcome-follow-through.fixture";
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

  it("決めた次の一歩を、次に試すことの下に成果画面と同じ書き方で1行ずつ出す", () => {
    const result = formatOutcomeText(
      { issue: "課題", hmw: "問い", idea: "採用案" },
      new Date("2026-10-01T03:00:00+09:00"),
      "ja",
      [
        nextStepFixture({
          owner: "山田",
          action: "同じ学部の5人に聞く",
          due: "2026-12-08",
          status: "planned",
        }),
        nextStepFixture({
          owner: "佐藤",
          action: "告知文を作る",
          due: null,
          status: "done",
        }),
      ],
    );
    expect(result).toContain(
      "次に試すこと\n・12月8日(火)になったら、山田が同じ学部の5人に聞く（まだ）\n・佐藤が告知文を作る（やった）\n",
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

  it("英語でも次の一歩を同じ形で出す", () => {
    const result = formatOutcomeText(
      { issue: "Challenge", hmw: "Question", idea: "Idea" },
      new Date("2026-10-01T03:00:00+09:00"),
      "en",
      [
        nextStepFixture({
          owner: "Sam",
          action: "ask five classmates",
          due: "2026-12-08",
          status: "doing",
        }),
        nextStepFixture({
          owner: "Kim",
          action: "draft the notice",
          due: null,
          status: "dropped",
        }),
      ],
    );
    expect(result).toContain(
      "What to try next\n- On Tue, Dec 8, Sam will ask five classmates (In progress)\n- Kim will draft the notice (Dropped)\n",
    );
  });
});
