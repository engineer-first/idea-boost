import type { AppLocale } from "@/contracts/app-locale";
import {
  PHASE_STEP_COUNTS,
  ROOM_PHASE_STEP_LABELS,
  type RoomStepPhase,
} from "@/contracts/phase";
import {
  SKIPPABLE_STEP_KINDS,
  type StepKind,
  stepKindAt,
} from "@/contracts/room-flow";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { getFacilitationGuide } from "./facilitation-guide";
import { PHASE_LABELS, PHASE_NUMBERS, type PhaseNumber } from "./phase-labels";
import { getPlannedStepMinutes } from "./step-minutes";

// 開始待ちの画面に出す「全体の流れ」。ステップ名は contracts の呼び方、
// 目安時間とやることは進行ガイドから組み立て、画面側で書き写さない。
// 目安時間は待機室で変えられ、変えた時間が既定より優先される。

// ステップでやることの種類。ステップの並び（contracts/room-flow.ts）の種類と同じ。
export type LobbyFlowStepKind = StepKind;

export type LobbyFlowStep = {
  phase: PhaseNumber;
  step: number;
  number: string;
  name: string;
  action: string;
  minutes: number;
  kind: LobbyFlowStepKind;
  // 開始待ちで外せるステップか。外せるのはグループ化・投票・2軸評価だけ。
  skippable: boolean;
  // 開始待ちで外したステップ。時間の合計に入れない。
  skipped: boolean;
};

export type LobbyFlowPhase = {
  phase: PhaseNumber;
  title: string;
  minutes: number;
  steps: readonly LobbyFlowStep[];
};

export type LobbyFlowOverview = {
  totalMinutes: number;
  phases: readonly LobbyFlowPhase[];
};

// ステップでやることの種類。開始待ちの全体の流れと、ボードのステップバーで同じ絵と色にする。
export function getStepKind(phase: RoomStepPhase): LobbyFlowStepKind {
  const kind = stepKindAt(phase.phase, phase.step);
  if (!kind)
    throw new Error(`ステップがありません: ${phase.phase}-${phase.step}`);
  return kind;
}

function buildStep(phaseNumber: PhaseNumber, step: number): LobbyFlowStep {
  const phase = { kind: "step", phase: phaseNumber, step } as RoomStepPhase;
  const guide = getFacilitationGuide(phase);
  if (!guide) throw new Error(`進行ガイドがありません: ${phaseNumber}-${step}`);
  const labels: Record<number, string> = ROOM_PHASE_STEP_LABELS[phaseNumber];
  return {
    phase: phaseNumber,
    step,
    number: `${phaseNumber}-${step}`,
    name: labels[step].replace(/^\d+-\d+\s*/, ""),
    action: guide.action,
    minutes: guide.durationMinutes,
    kind: getStepKind(phase),
    skippable: SKIPPABLE_STEP_KINDS.includes(getStepKind(phase)),
    skipped: false,
  };
}

function sumMinutes(
  items: readonly { minutes: number; skipped?: boolean }[],
): number {
  return items.reduce(
    (total, item) => (item.skipped ? total : total + item.minutes),
    0,
  );
}

const LOBBY_FLOW_OVERVIEW: LobbyFlowOverview = (() => {
  const phases = PHASE_NUMBERS.map((phase) => {
    const steps = Array.from({ length: PHASE_STEP_COUNTS[phase] }, (_, index) =>
      buildStep(phase, index + 1),
    );
    return {
      phase,
      title: PHASE_LABELS[phase],
      minutes: sumMinutes(steps),
      steps,
    };
  });
  return { totalMinutes: sumMinutes(phases), phases };
})();

const ENGLISH_PHASE_TITLES: Record<PhaseNumber, string> = {
  1: "Define the challenge",
  2: "Frame the question",
  3: "Choose an idea",
};
const ENGLISH_STEPS: Record<string, { name: string; action: string }> = {
  "1-1": { name: "Write down challenges", action: "Write down challenges" },
  "1-2": { name: "Share your notes", action: "Take turns sharing" },
  "1-3": { name: "Group similar notes", action: "Group similar notes" },
  "1-4": { name: "Vote on challenges", action: "Vote on notes" },
  "1-5": { name: "Choose the challenge", action: "Choose one challenge" },
  "2-1": {
    name: "Turn the challenge into a question",
    action: "Reframe the challenge as a question",
  },
  "2-2": { name: "Share your questions", action: "Take turns sharing" },
  "2-3": { name: "Vote on questions", action: "Vote on questions" },
  "2-4": { name: "Choose the question", action: "Choose one question" },
  "3-1": { name: "Write solutions", action: "Write down solutions" },
  "3-2": { name: "Share solutions", action: "Take turns sharing" },
  "3-3": { name: "Compare solutions", action: "Move notes to compare" },
  "3-4": { name: "Vote on solutions", action: "Vote on solutions" },
  "3-5": { name: "Choose a solution", action: "Choose one solution" },
};

// 待機室で変えた時間をステップへ当て、フェーズの合計と全体を数え直す。
// アイデアから始める部屋（startPhase 3）は、通らない課題・問いのフェーズを並べず、時間にも数えない。
export function getLobbyFlowOverview(
  locale: AppLocale = "ja",
  stepMinutes: StepMinutesMap = {},
  skippedSteps: readonly string[] = [],
  startPhase: PhaseNumber = 1,
): LobbyFlowOverview {
  const english = locale === "en";
  if (
    !english &&
    Object.keys(stepMinutes).length === 0 &&
    skippedSteps.length === 0 &&
    startPhase === 1
  )
    return LOBBY_FLOW_OVERVIEW;
  const phases = LOBBY_FLOW_OVERVIEW.phases
    .filter((phase) => phase.phase >= startPhase)
    .map((phase) => {
      const steps = phase.steps.map((step) => ({
        ...step,
        ...(english
          ? (ENGLISH_STEPS[step.number] ?? {
              name: step.name,
              action: step.action,
            })
          : {}),
        minutes: getPlannedStepMinutes(
          { kind: "step", phase: step.phase, step: step.step } as RoomStepPhase,
          stepMinutes,
        ),
        skipped: skippedSteps.includes(step.number),
      }));
      return {
        ...phase,
        title: english ? ENGLISH_PHASE_TITLES[phase.phase] : phase.title,
        minutes: sumMinutes(steps),
        steps,
      };
    });
  return { totalMinutes: sumMinutes(phases), phases };
}
