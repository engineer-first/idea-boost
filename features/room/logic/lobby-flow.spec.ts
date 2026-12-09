import { describe, expect, it } from "vitest";
import { PHASE_STEP_COUNTS, ROOM_PHASE_STEP_LABELS } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { getFacilitationGuide } from "./facilitation-guide";
import { getArrangedFlowOverview, getLobbyFlowOverview } from "./lobby-flow";

describe("getLobbyFlowOverview", () => {
  const overview = getLobbyFlowOverview();
  const steps = overview.phases.flatMap((phase) => phase.steps);

  it("3フェーズの全ステップを進行の順に並べる", () => {
    expect(overview.phases.map((phase) => phase.phase)).toEqual([1, 2, 3]);
    expect(steps.map((step) => step.number)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "1-5",
      "2-1",
      "2-2",
      "2-3",
      "2-4",
      "3-1",
      "3-2",
      "3-3",
      "3-4",
      "3-5",
    ]);
    expect(steps).toHaveLength(
      PHASE_STEP_COUNTS[1] + PHASE_STEP_COUNTS[2] + PHASE_STEP_COUNTS[3],
    );
  });

  it("ステップ名は番号を除いたステップの呼び方、目安時間は進行ガイドの所要時間にする", () => {
    for (const step of steps) {
      const phase = step.phase as 1 | 2 | 3;
      const labels: Record<number, string> = ROOM_PHASE_STEP_LABELS[phase];
      expect(step.name).toBe(labels[step.step].replace(/^\d+-\d+\s*/, ""));
      expect(step.minutes).toBe(
        getFacilitationGuide(buildPhaseStep(step.step, phase))?.durationMinutes,
      );
    }
  });

  it("フェーズと全体の目安時間はステップの所要時間の合計にする", () => {
    expect(overview.phases.map((phase) => phase.minutes)).toEqual([26, 23, 31]);
    expect(overview.totalMinutes).toBe(80);
  });

  it("全ステップに14字以内のやることを1つ持たせる", () => {
    for (const step of steps) {
      expect(step.action.length, step.number).toBeGreaterThan(0);
      expect(step.action.length, step.number).toBeLessThanOrEqual(14);
    }
  });

  it("ステップの種類を書く・共有・グループ化・投票・決定・2軸マップに分ける", () => {
    expect(
      Object.fromEntries(steps.map((step) => [step.number, step.kind])),
    ).toEqual({
      "1-1": "write",
      "1-2": "share",
      "1-3": "group",
      "1-4": "vote",
      "1-5": "decide",
      "2-1": "write",
      "2-2": "share",
      "2-3": "vote",
      "2-4": "decide",
      "3-1": "write",
      "3-2": "share",
      "3-3": "map",
      "3-4": "vote",
      "3-5": "decide",
    });
  });
});

describe("getLobbyFlowOverview の時間の変更", () => {
  it("変えたステップの時間で、フェーズの合計と全体を数え直す", () => {
    const base = getLobbyFlowOverview("ja");
    for (const locale of ["ja", "en"] as const) {
      const changed = getLobbyFlowOverview(locale, { "1-2": 8, "3-5": 1 });
      const step = (number: string) =>
        changed.phases
          .flatMap((phase) => phase.steps)
          .find((item) => item.number === number);
      expect(step("1-2")?.minutes).toBe(8);
      expect(step("3-5")?.minutes).toBe(1);
      expect(step("1-1")?.minutes).toBe(3);
      expect(changed.phases[0].minutes).toBe(base.phases[0].minutes + 2);
      expect(changed.phases[1].minutes).toBe(base.phases[1].minutes);
      expect(changed.phases[2].minutes).toBe(base.phases[2].minutes - 9);
      expect(changed.totalMinutes).toBe(base.totalMinutes - 7);
    }
  });
});

describe("getLobbyFlowOverview の外したステップ", () => {
  it("外せるのはグループ化・投票・2軸評価だけで、外したステップは時間の合計に入れない", () => {
    const base = getLobbyFlowOverview("ja");
    const all = base.phases.flatMap((phase) => phase.steps);
    expect(
      all.filter((step) => step.skippable).map((step) => step.number),
    ).toEqual(["1-3", "1-4", "2-3", "3-3", "3-4"]);
    expect(all.some((step) => step.skipped)).toBe(false);
    const changed = getLobbyFlowOverview("ja", {}, ["1-3", "3-4"]);
    const step = (number: string) =>
      changed.phases
        .flatMap((phase) => phase.steps)
        .find((item) => item.number === number);
    expect(step("1-3")?.skipped).toBe(true);
    expect(step("3-4")?.skipped).toBe(true);
    expect(step("1-4")?.skipped).toBe(false);
    const minutesOf = (number: string) =>
      all.find((item) => item.number === number)?.minutes ?? 0;
    expect(changed.phases[0].minutes).toBe(
      base.phases[0].minutes - minutesOf("1-3"),
    );
    expect(changed.phases[2].minutes).toBe(
      base.phases[2].minutes - minutesOf("3-4"),
    );
    expect(changed.totalMinutes).toBe(
      base.totalMinutes - minutesOf("1-3") - minutesOf("3-4"),
    );
  });
});

describe("getArrangedFlowOverview（並びから組み立てる一覧）", () => {
  it("並びの順に行を並べ、番号はルームと同じ数え方、既定のステップは既定の名前と時間にする", () => {
    const overview = getArrangedFlowOverview(
      "ja",
      { "1-4": 7 },
      [
        { id: "1-1", phase: 1, kind: "write" },
        { id: "1-4", phase: 1, kind: "vote" },
        { id: "1-2", phase: 1, kind: "share" },
        { id: "3-1", phase: 3, kind: "write" },
      ],
      1,
    );
    expect(overview.phases.map((phase) => phase.phase)).toEqual([1, 2, 3]);
    const [first, second, third] = overview.phases;
    expect(first.steps.map((step) => [step.id, step.number])).toEqual([
      ["1-1", "1-1"],
      ["1-4", "1-2"],
      ["1-2", "1-3"],
    ]);
    expect(first.steps[1].name).toBe(
      getLobbyFlowOverview().phases[0].steps[3].name,
    );
    expect(first.steps[1].minutes).toBe(7);
    expect(first.minutes).toBe(
      first.steps.reduce((total, step) => total + step.minutes, 0),
    );
    expect(second.steps).toEqual([]);
    expect(third.steps.map((step) => step.id)).toEqual(["3-1"]);
    expect(overview.totalMinutes).toBe(first.minutes + third.minutes);
  });

  it("足したステップは同じフェーズの同じ種類の名前と時間、既定に無い組み合わせは種類の名前にする", () => {
    const overview = getArrangedFlowOverview(
      "ja",
      { "2-3": 9 },
      [
        { id: "2-1", phase: 2, kind: "write" },
        { id: "x1", phase: 2, kind: "vote" },
        { id: "x2", phase: 2, kind: "group" },
      ],
      1,
    );
    const [, question] = overview.phases;
    expect(question.steps[1].name).toBe(
      getLobbyFlowOverview().phases[1].steps[2].name,
    );
    // 足したステップは待機室で時間を変えない。既定の時間を使う。
    expect(question.steps[1].minutes).toBe(
      getLobbyFlowOverview().phases[1].steps[2].minutes,
    );
    expect(question.steps[2].name).toBe("グループ化");
    expect(question.steps[2].kind).toBe("group");
  });
});
