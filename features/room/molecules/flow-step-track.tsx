import { ArrowRight } from "lucide-react";
import { listFlowSteps, PHASE_NUMBERS } from "@/contracts/room-flow";
import { cn } from "@/lib/utils";
import styles from "./flow-step-track.module.css";
import { STEP_KIND_ICONS } from "./step-kind-icons";

export type FlowStepTrackProps = {
  // 開始待ちで外すステップ（"1-3" の形）。外したステップは並びに出さない。
  skippedSteps: readonly string[];
  // フェーズの短い名前（課題・問い・アイデア）。渡せばアイコンの列の上に出す。
  phaseNames?: Record<1 | 2 | 3, string>;
  // row は 1 行に矢印でつなぐ（収まらない幅ではフェーズごとの行に切り替える）。
  // stack は常にフェーズごとに行を分ける。
  layout?: "row" | "stack";
  className?: string;
  "data-testid"?: string;
};

// 流れの絵。ステップの種類ごとに同じアイコンと色で並べ、フェーズは間の矢印と余白で分ける。
// 読み上げは呼び出し側の文言で伝えるので、絵そのものは読ませない。
export function FlowStepTrack({
  skippedSteps,
  phaseNames,
  layout = "row",
  className,
  "data-testid": testId,
}: FlowStepTrackProps) {
  const steps = listFlowSteps(skippedSteps);
  return (
    <div
      aria-hidden
      className={cn(styles.frame, className)}
      data-testid={testId}
    >
      <div className={styles.track} data-layout={layout}>
        {PHASE_NUMBERS.map((phase) => (
          <div key={phase} className={styles.phaseGroup}>
            {phase > 1 && layout === "row" && (
              <ArrowRight className={styles.arrow} />
            )}
            <div className={styles.phase}>
              {phaseNames && (
                <span className={styles.phaseName}>{phaseNames[phase]}</span>
              )}
              <span className={styles.steps}>
                {steps
                  .filter((step) => step.phase === phase)
                  .map((step) => {
                    const Icon = STEP_KIND_ICONS[step.kind];
                    return (
                      <span
                        key={step.key}
                        className={styles.step}
                        data-kind={step.kind}
                      >
                        <Icon />
                      </span>
                    );
                  })}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
