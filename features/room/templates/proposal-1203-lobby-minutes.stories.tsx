import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { getLobbyFlowOverview } from "../logic/lobby-flow";
import { LobbyFlowGuide } from "../molecules/lobby-flow-guide";
import styles from "../molecules/lobby-flow-guide.module.css";
import { STEP_KIND_ICONS } from "../molecules/step-kind-icons";

// 案：待機室でステップごとの時間を変える（2026-12-03 の画面収録、指摘 5）。
// オーナーの声：「個別に変えられればよい」「新しい UI を増やしたくない」。
// 今の「全体の流れ」にある各ステップの「◯分」を、その場で変えられる形にする。
// フェーズの合計と全体の「約◯分」は、変えたらすぐ数え直す。
// 案C は、録画で最初に話していた「1-1 を変えると 2-1・3-1 にもそろう」を足した形
// （2-1・3-1 を後から個別に変えたら、それ以降はそろえない）。

type Variant = "current" | "a" | "b" | "c";

const PHASE_MARKERS = { 1: "①", 2: "②", 3: "③" } as const;
const MIN = 1;
const MAX = 30;

function clamp(value: number) {
  return Math.min(MAX, Math.max(MIN, Math.round(value)));
}

function MinutesInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className={`${styles.minutes} inline-flex items-baseline gap-0.5`}>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`${label}の時間（分）`}
        value={draft ?? String(value)}
        onFocus={(event) => {
          setDraft(String(value));
          event.currentTarget.select();
        }}
        onChange={(event) =>
          setDraft(event.currentTarget.value.replace(/[^0-9]/g, ""))
        }
        onBlur={() => {
          if (draft) onChange(clamp(Number(draft)));
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const next = clamp(value + (event.key === "ArrowUp" ? 1 : -1));
            onChange(next);
            setDraft(String(next));
          }
        }}
        className="w-7 rounded-sm border-0 border-b border-dashed border-muted-foreground bg-transparent p-0 text-right text-foreground tabular-nums outline-none hover:bg-muted focus:border-solid focus:border-primary focus:bg-primary-soft"
      />
      分
    </span>
  );
}

function MinutesStepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <span className={`${styles.minutes} inline-flex items-center gap-1`}>
      <button
        type="button"
        aria-label={`${label}を1分短く`}
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground opacity-0 group-hover/step:opacity-100 group-focus-within/step:opacity-100 hover:bg-muted focus-visible:opacity-100"
        onClick={() => onChange(clamp(value - 1))}
      >
        <Minus aria-hidden="true" className="size-3.5" />
      </button>
      <span aria-live="polite" className="w-9 text-center text-foreground">
        {value}分
      </span>
      <button
        type="button"
        aria-label={`${label}を1分長く`}
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground opacity-0 group-hover/step:opacity-100 group-focus-within/step:opacity-100 hover:bg-muted focus-visible:opacity-100"
        onClick={() => onChange(clamp(value + 1))}
      >
        <Plus aria-hidden="true" className="size-3.5" />
      </button>
    </span>
  );
}

function EditableFlow({ variant }: { variant: Exclude<Variant, "current"> }) {
  const overview = getLobbyFlowOverview("ja");
  const [minutes, setMinutes] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      overview.phases.flatMap((phase) =>
        phase.steps.map((step) => [step.number, step.minutes]),
      ),
    ),
  );
  // 案C：2-◯・3-◯ のうち、個別に変えたもの。
  const [detached, setDetached] = useState<ReadonlySet<string>>(new Set());
  // 案C：変えた 1-◯。
  const [edited, setEdited] = useState<ReadonlySet<string>>(new Set());
  const change = (number: string, next: number) => {
    if (number.startsWith("1-"))
      setEdited((current) => new Set(current).add(number));
    setMinutes((current) => {
      const updated = { ...current, [number]: next };
      if (variant === "c" && number.startsWith("1-")) {
        const step = number.slice(2);
        for (const phase of ["2", "3"]) {
          const sibling = `${phase}-${step}`;
          if (sibling in updated && !detached.has(sibling))
            updated[sibling] = next;
        }
      }
      return updated;
    });
    if (variant === "c" && !number.startsWith("1-")) {
      setDetached((current) => new Set(current).add(number));
    }
  };
  const phaseMinutes = (steps: ReadonlyArray<{ number: string }>) =>
    steps.reduce((sum, step) => sum + (minutes[step.number] ?? 0), 0);
  const total = overview.phases.reduce(
    (sum, phase) => sum + phaseMinutes(phase.steps),
    0,
  );
  return (
    <section className={styles.guide} aria-label="全体の流れ">
      <div className={styles.inner}>
        <div
          className={styles.flowHeading}
          style={{ borderTop: 0, paddingTop: 0 }}
        >
          <h2 className={styles.title}>全体の流れ</h2>
          <span className={styles.total}>約{total}分</span>
        </div>
        <ol className={styles.phases}>
          {overview.phases.map((phase) => (
            <li key={phase.phase} className={styles.phase}>
              <h3 className={styles.phaseHeading}>
                <span>
                  {PHASE_MARKERS[phase.phase]} {phase.title}
                </span>
                <span className={styles.minutes}>
                  {phaseMinutes(phase.steps)}分
                </span>
              </h3>
              <ol className={styles.steps}>
                {phase.steps.map((step) => {
                  const Icon = STEP_KIND_ICONS[step.kind];
                  const label = `${step.number} ${step.name}`;
                  const value = minutes[step.number] ?? step.minutes;
                  const linked =
                    variant === "c" &&
                    !step.number.startsWith("1-") &&
                    !detached.has(step.number);
                  return (
                    <li
                      key={step.number}
                      className={`${styles.step} group/step`}
                      data-kind={step.kind}
                    >
                      <span aria-hidden="true" className={styles.icon}>
                        <Icon className="size-4" />
                      </span>
                      <span className={styles.name}>
                        <span className={styles.number}>{step.number}</span>{" "}
                        {step.name}
                      </span>
                      <span className={styles.action}>{step.action}</span>
                      {variant === "b" ? (
                        <MinutesStepper
                          label={label}
                          value={value}
                          onChange={(next) => change(step.number, next)}
                        />
                      ) : (
                        <span className="inline-flex items-baseline gap-1">
                          {linked && edited.has(`1-${step.number.slice(2)}`) ? (
                            <span className="text-xs text-muted-foreground">
                              1-{step.number.slice(2)}と同じ
                            </span>
                          ) : null}
                          <MinutesInput
                            label={label}
                            value={value}
                            onChange={(next) => change(step.number, next)}
                          />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function LobbyMinutesProposal({ variant }: { variant: Variant }) {
  return (
    <div className="bg-muted p-4" style={{ width: 560 }}>
      {variant === "current" ? (
        <LobbyFlowGuide />
      ) : (
        <EditableFlow variant={variant} />
      )}
    </div>
  );
}

const meta = {
  title: "Proposals/1203/5 LobbyMinutes",
  component: LobbyMinutesProposal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof LobbyMinutesProposal>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 今：時間は読むだけ。 */
export const Current: Story = { args: { variant: "current" } };

/** 案A：「◯分」の数字に点線の下線。押すとそのまま打ち替えられ、↑↓で1分ずつ。合計はすぐ変わる。 */
export const ProposalA: Story = { args: { variant: "a" } };

/** 案B：行にカーソルを乗せる（キーボードで入る）と、数字の両側に −／＋ が出る。 */
export const ProposalB: Story = { args: { variant: "b" } };

/** 案C：案Aに「1-◯ を変えると 2-◯・3-◯ もそろう（後から個別に変えたらそろえない）」を足す。 */
export const ProposalC: Story = { args: { variant: "c" } };
