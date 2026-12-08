// ルームの流れ。3つのフェーズのステップを「やることの種類」の並びで持つ、ステップの定義の正本。
// ステップ数・投票と決定の位置・外せるステップ・次のステップは、ここから決める。
// RoomDO の進行状態は「フェーズ番号・ステップ番号」のまま（番号は並びの位置）。

export const STEP_KINDS = [
  "write",
  "share",
  "group",
  "vote",
  "map",
  "decide",
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export const PHASE_NUMBERS = [1, 2, 3] as const;
export type PhaseNumber = (typeof PHASE_NUMBERS)[number];

// 書く（個人）→ 共有 →（整理・2軸）→ 投票 → 決定。
export const ROOM_FLOW = {
  1: ["write", "share", "group", "vote", "decide"],
  2: ["write", "share", "vote", "decide"],
  3: ["write", "share", "map", "vote", "decide"],
} as const satisfies Record<PhaseNumber, readonly StepKind[]>;

// 開始待ちで外せる種類。書く・共有・決定は次のステップの材料を作るので外せない。
export const SKIPPABLE_STEP_KINDS: readonly StepKind[] = [
  "group",
  "vote",
  "map",
];

export function stepKindAt(phase: PhaseNumber, step: number): StepKind | null {
  const kinds: readonly StepKind[] = ROOM_FLOW[phase];
  return kinds[step - 1] ?? null;
}

// その種類のステップ番号（1始まり）。フェーズに無ければ null。
export function stepNumberOf(
  phase: PhaseNumber,
  kind: StepKind,
): number | null {
  const kinds: readonly StepKind[] = ROOM_FLOW[phase];
  const index = kinds.indexOf(kind);
  return index < 0 ? null : index + 1;
}

export type FlowStep = {
  phase: PhaseNumber;
  step: number;
  kind: StepKind;
  // "1-3" の形の鍵。
  key: string;
};

// 通るフェーズ。アイデアから始めたルーム（startPhase 3）は、課題・問いのフェーズを通らない。
export function listFlowPhases(startPhase: PhaseNumber = 1): PhaseNumber[] {
  return PHASE_NUMBERS.filter((phase) => phase >= startPhase);
}

// 3フェーズのステップを進む順に並べる。開始待ちで外したステップ（"1-3" の形）と、
// 始めるフェーズより前のフェーズのステップは除く。
export function listFlowSteps(
  skippedSteps: readonly string[],
  startPhase: PhaseNumber = 1,
): readonly FlowStep[] {
  return listFlowPhases(startPhase)
    .flatMap((phase) =>
      ROOM_FLOW[phase].map((kind, index) => ({
        phase,
        step: index + 1,
        kind,
        key: `${phase}-${index + 1}`,
      })),
    )
    .filter((item) => !skippedSteps.includes(item.key));
}
