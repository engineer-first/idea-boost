import { describe, expect, it } from "vitest";
import {
  defaultFlowSteps,
  FLOW_STEPS_MAX,
  FlowStepsSchema,
} from "@/contracts/flow-steps";
import {
  addStepOfKind,
  canAddStep,
  canRemoveStep,
  flowGapsOf,
  flowStepsAfterStartPhaseChange,
  flowWarningsOf,
  isPresetOrder,
  moveStepBy,
  moveStepToGap,
  presetOrderOf,
  removeStepFrom,
  restoreStep,
  skippedStepGapOf,
  skippedStepsOf,
  stepMoveTargets,
} from "./flow-step-order";

const ids = (steps: readonly { id: string }[]) => steps.map((step) => step.id);
const PRESET = defaultFlowSteps([], 1);
// 足したステップの識別子を決まった形にする。
const counter = () => {
  let count = 0;
  return () => `x${++count}`;
};

describe("流れの一覧でステップを並べ替える", () => {
  it("書く・共有・決定も含め、どの行も前後へ1つずつ動かせる", () => {
    expect(ids(moveStepBy(PRESET, "1-1", 1, 1) ?? []).slice(0, 3)).toEqual([
      "1-2",
      "1-1",
      "1-3",
    ]);
    expect(ids(moveStepBy(PRESET, "1-5", -1, 1) ?? []).slice(0, 5)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-5",
      "1-4",
    ]);
    expect(moveStepBy(PRESET, "1-1", -1, 1)).toBeNull();
    expect(moveStepBy(PRESET, "3-5", 1, 1)).toBeNull();
  });

  it("フェーズの端から先へ動かすと、隣のフェーズへ入り、合わない既定の識別子は足したステップの識別子に替える", () => {
    const next = counter();
    // 1-5（決定）を問いのフェーズの先頭へ。問いの決定（2-4）があるので、足したステップの識別子になる。
    const down = moveStepBy(PRESET, "1-5", 1, 1, next) ?? [];
    expect(down.slice(3, 6)).toEqual([
      { id: "1-4", phase: 1, kind: "vote" },
      { id: "x1", phase: 2, kind: "decide" },
      { id: "2-1", phase: 2, kind: "write" },
    ]);
    expect(FlowStepsSchema.safeParse(down).success).toBe(true);
    // 問いの書く（2-1）を課題のフェーズの最後へ。課題の書く（1-1）があるので足したステップの識別子になる。
    const skipped = removeStepFrom(PRESET, "1-4");
    const up = moveStepBy(skipped, "2-1", -1, 1, next) ?? [];
    expect(up[4]).toEqual({ id: "x2", phase: 1, kind: "write" });
    // 投票（2-3）を課題のフェーズの最後へ。課題の投票（1-4）を外していれば、その既定の識別子を使う。
    const voteUp = moveStepToGap(skipped, "2-3", "1:end", next) ?? [];
    expect(voteUp.slice(0, 5).map((step) => step.id)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-5",
      "1-4",
    ]);
    expect(FlowStepsSchema.safeParse(voteUp).success).toBe(true);
  });

  it("始めるフェーズより前のフェーズへは動かさない", () => {
    const ideas = defaultFlowSteps([], 3);
    expect(moveStepBy(ideas, "3-1", -1, 3)).toBeNull();
  });

  it("持って離せる所は、通るフェーズのどの行の間でもよく、動かしても並びが変わらない所は除く", () => {
    const targets = stepMoveTargets(PRESET, "1-3", 1);
    expect(targets).not.toContain("1:1-3");
    expect(targets).not.toContain("1:1-4");
    expect(targets).toContain("1:1-1");
    expect(targets).toContain("1:end");
    expect(targets).toContain("3:end");
    expect(targets).toHaveLength(flowGapsOf(PRESET, 1).length - 2);
    const moved = moveStepToGap(PRESET, "1-3", "1:1-1", counter()) ?? [];
    expect(ids(moved).slice(0, 3)).toEqual(["1-3", "1-1", "1-2"]);
    expect(moveStepToGap(PRESET, "1-3", "1:1-3", counter())).toBeNull();
  });

  it("足したステップを同じフェーズの中で動かしても、識別子（変えた時間の鍵）は変わらない", () => {
    const steps = addStepOfKind(PRESET, "vote", 1, "1:end", () => "xvote");
    const moved = moveStepToGap(steps, "xvote", "1:1-1", counter()) ?? [];
    expect(ids(moved)).toEqual(["xvote", ...ids(PRESET)]);
  });

  it("自分のすぐ後ろの行の間と、もう無い行・行の間へは動かさない", () => {
    expect(moveStepToGap(PRESET, "1-3", "1:1-4", counter())).toBeNull();
    expect(moveStepToGap(PRESET, "1-5", "1:end", counter())).toBeNull();
    expect(moveStepToGap(PRESET, "xgone", "1:1-1", counter())).toBeNull();
    expect(moveStepToGap(PRESET, "1-3", "1:xgone", counter())).toBeNull();
    expect(stepMoveTargets(PRESET, "xgone", 1)).toEqual([]);
  });

  it("並びの上限（FLOW_STEPS_MAX）に届いたら、それ以上は足せない", () => {
    const stepsOf = (length: number) =>
      Array.from({ length }, (_, index) => ({
        id: `x${index}`,
        phase: 3 as const,
        kind: "write" as const,
      }));
    expect(canAddStep(stepsOf(FLOW_STEPS_MAX - 1))).toBe(true);
    expect(canAddStep(stepsOf(FLOW_STEPS_MAX))).toBe(false);
  });

  it("もう無いステップは外せない", () => {
    expect(canRemoveStep(PRESET, "xgone")).toBe(false);
  });

  it("外した行を戻すと、ほかの人が並びを変えた後でも、すぐ後ろにあった行の前へ入る", () => {
    const vote = PRESET[3];
    // 外している間に、すぐ後ろの行（1-5）が先頭へ動いた。
    const changed =
      moveStepToGap(removeStepFrom(PRESET, "1-4"), "1-5", "1:1-1") ?? [];
    expect(ids(restoreStep(changed, vote, PRESET)).slice(0, 5)).toEqual([
      "1-4",
      "1-5",
      "1-1",
      "1-2",
      "1-3",
    ]);
    // 後ろの行もなくなっていれば、次のフェーズへはみ出さず、そのフェーズの最後へ入る。
    const noDecide = removeStepFrom(removeStepFrom(PRESET, "1-4"), "1-5");
    expect(ids(restoreStep(noDecide, vote, PRESET)).slice(0, 5)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "2-1",
    ]);
  });

  it("外した行がもう戻っていれば、重ねて足さない", () => {
    expect(restoreStep(PRESET, PRESET[3], PRESET)).toEqual(PRESET);
  });

  it("どの種類も外せるが、最後の1つは外さない", () => {
    expect(canRemoveStep(PRESET, "1-1")).toBe(true);
    expect(canRemoveStep(PRESET, "3-5")).toBe(true);
    expect(canRemoveStep([{ id: "3-1", phase: 3, kind: "write" }], "3-1")).toBe(
      false,
    );
  });

  it("同じ種類を2回置ける。既定のステップが並んでいれば、2回目は足したステップの識別子で入る", () => {
    const next = counter();
    const twice = addStepOfKind(PRESET, "vote", 1, "1:1-5", next);
    expect(ids(twice).slice(0, 6)).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "x1",
      "1-5",
    ]);
    expect(FlowStepsSchema.safeParse(twice).success).toBe(true);
    // 既定に無い組み合わせ（アイデアのフェーズのグループ化）も足せる。
    const group = addStepOfKind(PRESET, "group", 3, "3:end", next);
    expect(group.at(-1)).toEqual({ id: "x2", phase: 3, kind: "group" });
  });

  it("入れる所を指定しないで足すと、外した既定のステップは元の位置へ、2回目は同じ種類の後ろへ入る", () => {
    const next = counter();
    const skipped = removeStepFrom(PRESET, "1-4");
    expect(
      ids(addStepOfKind(skipped, "vote", 1, null, next)).slice(0, 5),
    ).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
    expect(
      ids(addStepOfKind(PRESET, "write", 1, null, next)).slice(0, 3),
    ).toEqual(["1-1", "x1", "1-2"]);
    // 同じ種類も決定も無いフェーズでは、フェーズの最後へ入る。
    const writeOnly = [{ id: "3-1", phase: 3, kind: "write" }] as const;
    expect(addStepOfKind(writeOnly, "vote", 3, null, next).at(-1)?.kind).toBe(
      "vote",
    );
  });

  it("並べ替えていない並び（外せるステップを外しただけ）だけをプリセットの順と見なす", () => {
    expect(isPresetOrder(PRESET, 1)).toBe(true);
    expect(isPresetOrder(defaultFlowSteps(["1-3"], 3), 3)).toBe(true);
    expect(isPresetOrder(moveStepBy(PRESET, "1-3", 1, 1) ?? [], 1)).toBe(false);
    // 始めるフェーズより前のステップが残る並びは、そのままでは送れない。
    expect(isPresetOrder(PRESET, 3)).toBe(false);
    // 書く・共有・決定を外した並びは、外したステップとしては送れない。
    expect(isPresetOrder(removeStepFrom(PRESET, "1-1"), 1)).toBe(false);
    expect(isPresetOrder(removeStepFrom(PRESET, "3-5"), 1)).toBe(false);
  });

  it("おすすめの並びは、外したステップも戻し、問いのグループ化を持つ並び", () => {
    const changed = removeStepFrom(
      moveStepBy(PRESET, "1-3", 1, 1) ?? [],
      "2-3",
    );
    expect(isPresetOrder(changed, 1)).toBe(false);
    // 問いのフェーズを通る並びは、問いの共有と投票の間にグループ化を持つ。
    expect(ids(presetOrderOf(1)).slice(5, 10)).toEqual([
      "2-1",
      "2-2",
      "xgroup2",
      "2-3",
      "2-4",
    ]);
    expect(presetOrderOf(3)).toEqual(defaultFlowSteps([], 3));
  });

  it("始めるフェーズを変えた後は、課題のグループ化を外していない流れだけ、問いのグループ化を持つ並びにする", () => {
    expect(ids(flowStepsAfterStartPhaseChange(["3-3"], 1) ?? [])).toEqual(
      ids(presetOrderOf(1)).filter((id) => id !== "3-3"),
    );
    // 課題のグループ化を外した流れ（投票だけで決める見本など）は、問いでもグループ化しない。
    expect(flowStepsAfterStartPhaseChange(["1-3"], 1)).toBeNull();
    // 問いのフェーズを通らない流れは、並びを持たない。
    expect(flowStepsAfterStartPhaseChange([], 3)).toBeNull();
  });

  it("外した既定のステップは、並んでいる既定のステップのうち、後ろの番号の行の前へ戻る", () => {
    const skipped = PRESET.filter((step) => !["1-3", "1-4"].includes(step.id));
    expect(skippedStepGapOf(skipped, "1-3")).toBe("1:1-5");
    expect(skippedStepGapOf(skipped, "1-4")).toBe("1:1-5");
    expect(skippedStepGapOf(removeStepFrom(PRESET, "3-4"), "3-4")).toBe(
      "3:3-5",
    );
    // 後ろの行が無ければ、フェーズの最後へ。
    const noDecide = removeStepFrom(removeStepFrom(PRESET, "2-3"), "2-4");
    expect(skippedStepGapOf(noDecide, "2-3")).toBe("2:end");
  });

  it("並びから外したステップを、通らないフェーズの外したステップを残して求める", () => {
    const steps = removeStepFrom(defaultFlowSteps([], 3), "3-3");
    expect(skippedStepsOf(steps, 3, ["1-3", "3-4"])).toEqual(["1-3", "3-3"]);
  });
});

describe("成り立ちにくい並びの知らせ", () => {
  it("おすすめの並びには何も知らせない", () => {
    expect(flowWarningsOf(PRESET, 1)).toEqual([]);
    expect(flowWarningsOf(defaultFlowSteps(["1-3", "3-4"], 1), 1)).toEqual([]);
  });

  it("書くが無い・決定が無い・書く前の共有や決定を、フェーズごとに知らせる", () => {
    const noWrite = removeStepFrom(PRESET, "2-1");
    expect(flowWarningsOf(noWrite, 1)).toEqual([{ phase: 2, type: "noWrite" }]);
    const noDecide = removeStepFrom(PRESET, "3-5");
    expect(flowWarningsOf(noDecide, 1)).toEqual([
      { phase: 3, type: "noDecide" },
    ]);
    const decideFirst = moveStepToGap(PRESET, "1-5", "1:1-1", counter()) ?? [];
    expect(flowWarningsOf(decideFirst, 1)).toEqual([
      { phase: 1, type: "decideBeforeWrite" },
    ]);
    const shareFirst = moveStepBy(PRESET, "1-2", -1, 1) ?? [];
    expect(flowWarningsOf(shareFirst, 1)).toEqual([
      { phase: 1, type: "shareBeforeWrite" },
    ]);
  });

  it("どのフェーズの2軸評価と、課題・問いのフェーズのグループ化は成り立つので知らせず、アイデアのフェーズのグループ化だけ知らせる", () => {
    const next = counter();
    const group = addStepOfKind(PRESET, "group", 2, "2:2-3", next);
    const map = addStepOfKind(group, "map", 1, "1:1-4", next);
    expect(flowWarningsOf(map, 1)).toEqual([]);
    const ideaGroup = addStepOfKind(PRESET, "group", 3, "3:3-4", next);
    expect(flowWarningsOf(ideaGroup, 1)).toEqual([
      { phase: 3, type: "offPhase", kind: "group" },
    ]);
  });

  it("ステップが無いフェーズは、書くも決定も無いとは言わず、空のフェーズとして知らせる", () => {
    const withoutQuestions = PRESET.filter((step) => step.phase !== 2);
    expect(flowWarningsOf(withoutQuestions, 1)).toEqual([
      { phase: 2, type: "empty" },
    ]);
  });
});
