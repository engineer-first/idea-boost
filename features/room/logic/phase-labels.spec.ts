import { expect, it } from "vitest";
import { ROOM_PHASE_STEP_LABELS } from "@/contracts/phase";
import ja from "@/messages/ja/app.json";
import { PHASE_LABELS } from "./phase-labels";

const PHASE_SHORT_NAMES = { 1: "課題", 2: "問い", 3: "アイデア" } as const;
const STEP_SHORT_NAMES = {
  1: ["個人", "共有", "整理", "投票", "決定"],
  2: ["個人", "共有", "投票", "決定"],
  3: ["個人", "共有", "2軸評価", "投票", "決定"],
} as const;

// 中央上部のステップの並びと同じ呼び方。フェーズの最後は次のフェーズ、最後は成果。
const NEXT_NAMES = {
  1: ["共有", "整理", "投票", "決定", "問い"],
  2: ["共有", "投票", "決定", "アイデア"],
  3: ["共有", "2軸評価", "投票", "決定", "成果"],
} as const;

it("日本語の辞書のフェーズ・ステップ名は、進行の定義と同じ呼び方にする", () => {
  const location = ja.boardLocation;
  for (const phase of [1, 2, 3] as const) {
    expect(location.phaseTitles[phase]).toBe(PHASE_LABELS[phase]);
    expect(location.phaseNames[phase]).toBe(PHASE_SHORT_NAMES[phase]);
    STEP_SHORT_NAMES[phase].forEach((name, index) => {
      const step = index + 1;
      const key = `${phase}-${step}` as keyof typeof location.stepNames;
      expect(location.stepNames[key]).toBe(name);
      expect(location.nextLabels[key]).toBe(NEXT_NAMES[phase][index]);
      const labels: Record<number, string> = ROOM_PHASE_STEP_LABELS[phase];
      expect(`${key} ${location.fullSteps[key]}`).toBe(labels[step]);
    });
  }
});
