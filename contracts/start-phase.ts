import { z } from "zod";

// ルームを始めるフェーズ。1 は課題から 3 フェーズを通して進め、3 は課題と問いのフェーズを通らず、
// テーマに対するアイデアのフェーズ（3-1）から始める（「アイデアだけ出す」）。
// 開始待ちの間だけ、中の参加者なら誰でも選べる（ADR 0025）。問いだけ外す（2 から始める）形は、
// 決めた課題を問いの材料にするので、まだ選べない。
export const START_PHASES = [1, 3] as const;
export const StartPhaseSchema = z.union([z.literal(1), z.literal(3)]);
export type StartPhase = z.infer<typeof StartPhaseSchema>;
export const DEFAULT_START_PHASE: StartPhase = 1;
