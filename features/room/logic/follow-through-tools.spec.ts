import { describe, expect, it } from "vitest";
import {
  type Assumption,
  type AssumptionMap,
  FOLLOW_THROUGH_ASSUMPTIONS_MAX,
  FOLLOW_THROUGH_PANELS_MIN,
} from "@/contracts/outcome-follow-through";
import { followThroughResponseFixture } from "@/contracts/outcome-follow-through.fixture";
import {
  applyAssumptionChange,
  applyPremortemChange,
  assumptionQuadrant,
  clampLines,
  draftExperiment,
  storyboardPanels,
} from "./follow-through-tools";

const item = (overrides: Partial<Assumption> = {}): Assumption => ({
  id: "1f2e3d4c-5b6a-4789-8a0b-1c2d3e4f5a6b",
  text: "1 年生は相手を探している",
  importance: "high",
  evidence: "weak",
  fromPremortem: null,
  ...overrides,
});
const other = item({
  id: "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
  text: "学内で過ごしている",
  evidence: "strong",
});

describe("前提マップの操作", () => {
  const map: AssumptionMap = { items: [item(), other], firstId: item().id };

  it("置き場所から 4 つの区分と未配置を決める", () => {
    expect(assumptionQuadrant(item())).toBe("test-first");
    expect(assumptionQuadrant(other)).toBe("known");
    expect(assumptionQuadrant(item({ importance: "low" }))).toBe("later");
    expect(
      assumptionQuadrant(item({ importance: "low", evidence: "strong" })),
    ).toBe("ignore");
    expect(assumptionQuadrant(item({ evidence: null }))).toBe("unplaced");
  });

  it("最初に試す印は「重要なのに根拠がない」前提にだけ付き、そこから動かすと外れる", () => {
    expect(applyAssumptionChange(map, { kind: "first", id: other.id })).toBe(
      null,
    );
    expect(
      applyAssumptionChange(map, {
        kind: "place",
        id: item().id,
        importance: "high",
        evidence: "strong",
      }),
    ).toEqual({
      items: [item({ evidence: "strong" }), other],
      firstId: null,
    });
    expect(
      applyAssumptionChange(
        { ...map, firstId: null },
        { kind: "first", id: item().id },
      )?.firstId,
    ).toBe(item().id);
    expect(
      applyAssumptionChange(map, { kind: "remove", id: item().id }),
    ).toEqual({ items: [other], firstId: null });
  });

  it("上限・重複・もう無い前提への操作は当てない", () => {
    expect(
      applyAssumptionChange(map, { kind: "add", item: item() }),
    ).toBeNull();
    expect(
      applyAssumptionChange(
        {
          items: Array.from(
            { length: FOLLOW_THROUGH_ASSUMPTIONS_MAX },
            (_, i) =>
              item({
                id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
              }),
          ),
          firstId: null,
        },
        { kind: "add", item: other },
      ),
    ).toBeNull();
    expect(
      applyAssumptionChange(map, { kind: "remove", id: crypto.randomUUID() }),
    ).toBeNull();
  });
});

describe("プレモーテムの操作", () => {
  const reason = {
    id: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
    text: "誰も来なかった",
  };
  it("理由を足して消せ、重複は当てない", () => {
    expect(applyPremortemChange([], { kind: "add", reason })).toEqual([reason]);
    expect(applyPremortemChange([reason], { kind: "add", reason })).toBeNull();
    expect(
      applyPremortemChange([reason], { kind: "remove", id: reason.id }),
    ).toEqual([]);
  });
});

describe("ミニ実験の下書き", () => {
  const data = followThroughResponseFixture();
  it("5人に聞くは、案の賛否ではなく最近の実体験を聞く質問を、決めた内容から作る", () => {
    const draft = draftExperiment("interview-five", data, "ja");
    expect(draft).toContain(data.plan.hypothesis.problem);
    expect(draft).toContain("最近");
    expect(draft).not.toMatch(/使いたいですか|欲しいですか/);
  });
  it("申込みページは、案と困りごとを入れた告知文にする", () => {
    const draft = draftExperiment("landing-page", data, "ja");
    expect(draft).toContain(data.source.idea);
    expect(draft).toContain(data.plan.hypothesis.who);
  });
  it("仮説が空なら決まった内容で埋め、それも無ければ穴のまま残す", () => {
    const empty = followThroughResponseFixture({
      plan: {
        ...data.plan,
        hypothesis: {
          who: "",
          problem: "",
          method: "",
          alternative: "",
          difference: "",
        },
      },
      source: { issue: "", question: "", idea: "" },
    });
    const draft = draftExperiment("concierge", empty, "ja");
    expect(draft).toContain("［誰］");
    expect(draft).toContain("［案］");
    expect(draftExperiment("paper-prototype", data, "en")).toContain(
      data.source.idea,
    );
  });
});

describe("ストーリーボード", () => {
  it("書いていなければ 6 コマの空欄を出し、書いたコマはそのまま返す", () => {
    expect(storyboardPanels([])).toEqual(
      Array.from({ length: FOLLOW_THROUGH_PANELS_MIN }, () => ""),
    );
    const seven = Array.from({ length: 7 }, (_, i) => `コマ${i}`);
    expect(storyboardPanels(seven)).toEqual(seven);
  });
  it("画像のコマに入らない行は省き、最後の行を「…」で終える", () => {
    const measure = (text: string) => text.length * 10;
    expect(
      clampLines(["あいうえ", "おかきく", "けこ"], 2, 40, measure),
    ).toEqual(["あいうえ", "おかき…"]);
    expect(clampLines(["一行目", "二行目"], 5, 100, measure)).toEqual([
      "一行目",
      "二行目",
    ]);
  });
});
