import type { StepKind } from "@/contracts/room-flow";
import { cn } from "@/lib/utils";
import styles from "./flow-time-band.module.css";

export type FlowTimeBandPhase = {
  phase: number;
  steps: readonly { key: string; kind: StepKind; minutes: number }[];
};

export type FlowTimeBandProps = {
  // 通るフェーズと、並んでいるステップ（外したステップは渡さない）。
  phases: readonly FlowTimeBandPhase[];
  className?: string;
  "data-testid"?: string;
};

// 全体のうち、どこに時間を使うかを長さで見せる帯。ステップの種類ごとに一覧と同じ色にし、
// フェーズの間は少し空ける。数字は一覧と合計で読めるので、帯そのものは読ませない。
export function FlowTimeBand({
  phases,
  className,
  "data-testid": testId,
}: FlowTimeBandProps) {
  return (
    <div
      aria-hidden
      className={cn(styles.band, className)}
      data-testid={testId}
    >
      {phases.map((phase) => (
        <div
          key={phase.phase}
          className={styles.phase}
          style={{
            flexGrow: phase.steps.reduce((sum, step) => sum + step.minutes, 0),
          }}
        >
          {phase.steps.map((step) => (
            <span
              key={step.key}
              className={styles.segment}
              data-kind={step.kind}
              data-minutes={step.minutes}
              style={{ flexGrow: step.minutes }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
