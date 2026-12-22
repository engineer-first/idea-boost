"use client";

import { Pause, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Hint } from "@/components/ui/tooltip";
import type { FlowSteps } from "@/contracts/flow-steps";
import type { FlowStep } from "@/contracts/room-flow";
import { ADVANCE_NOTICE_MS } from "@/contracts/room-protocol";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { boardSampleSceneAt } from "../logic/board-sample-scene";
import { AdvanceNoticeBand } from "./advance-notice-band";
import {
  BOARD_SAMPLE_STAGE_WIDTH,
  BoardSampleStage,
} from "./board-sample-stage";
import styles from "./flow-board-sample.module.css";
import { SkippedStepsProvider } from "./skipped-steps-context";

// 流れを組み立てる画面で、選んだステップの「ルームの画面」を本物の付箋・シール・スタンプで見せる見本。
// 並びから外したステップの印は付かない（投票を外すと決定に票が無い、など）。付箋に人の名前は入れない。
// 「通しで見る」では、ステップの間に本物と同じ予告の帯（まって！）を挟んで画面を切り替える。

// 通しで見るときに、1 つの画面を見せる時間。予告の帯は、ルームと同じ長さ（ADVANCE_NOTICE_MS）で出す。
export const BOARD_SAMPLE_SCENE_MS = 2600;

export type FlowBoardSampleProps = {
  // 並んでいるステップ（外したステップは含めない）。
  steps: readonly FlowStep[];
  skippedSteps: SkippedSteps;
  // ルームのステップの並び（ADR 0045）。並べ替えた順の予告の行き先を、その並びで示す。
  flowSteps?: FlowSteps | null;
  selected: string;
  onSelect: (key: string) => void;
  // 押したボタンが見本ごと別の所へ移りうる選び方（印・止める）。移った先の同じボタンへ
  // フォーカスを渡せるよう、どのボタンかも渡す。渡さなければ onSelect を使う。
  onSelectKeepingFocus?: (key: string, target: "dot" | "play") => void;
  // 通しで見ている間に映しているステップ。止まっているときは null。
  onPlayingChange?: (key: string | null) => void;
  stepName: (key: string) => string;
  className?: string;
  // board：点々の地に直接、置き場所いっぱいに見せる。どの行の画面かが離れて見えるので、
  // 印の隣に今のステップの名前を出す。
  fit?: "board";
};

export function FlowBoardSample({
  steps,
  skippedSteps,
  flowSteps = null,
  selected,
  onSelect,
  onSelectKeepingFocus,
  onPlayingChange,
  stepName,
  className,
  fit,
}: FlowBoardSampleProps) {
  const t = useTranslations("app.boardSample");
  const rootRef = useRef<HTMLElement>(null);
  // 通しで見ている間の位置。notice: 次へ進む前の予告の帯を出している。
  const [playing, setPlaying] = useState<{
    key: string;
    notice: boolean;
    endsAt: number;
  } | null>(null);
  const shownKey = playing?.key ?? selected;
  const shownInSteps = steps.some((step) => step.key === shownKey);
  const scene =
    boardSampleSceneAt(steps, shownKey) ??
    (steps[0] ? boardSampleSceneAt(steps, steps[0].key) : null);

  const onPlayingChangeRef = useRef(onPlayingChange);
  onPlayingChangeRef.current = onPlayingChange;
  const playingKey = playing?.key ?? null;
  useEffect(() => {
    onPlayingChangeRef.current?.(playingKey);
  }, [playingKey]);

  // 止めて、映していた画面を選んだままにする。押したボタンが見本ごと移っても、
  // フォーカスが見本の中にあれば移った先の「通しで見る」へ渡す。
  const finishRef = useRef<(key: string) => void>(() => {});
  finishRef.current = (key: string) => {
    const keepFocus = rootRef.current?.contains(document.activeElement);
    setPlaying(null);
    if (keepFocus && onSelectKeepingFocus) onSelectKeepingFocus(key, "play");
    else onSelect(key);
  };
  const stop = () => {
    if (playing) finishRef.current(playing.key);
  };
  // 通しで見ている間にほかから選ばれたら（行を押したなど）、止めてそれを見せる。
  const [seenSelected, setSeenSelected] = useState(selected);
  if (seenSelected !== selected) {
    setSeenSelected(selected);
    if (playing) setPlaying(null);
  }

  // 次へ進むタイマー。親が描き直しても数え直さないよう、次のステップは鍵で持つ。
  const playingIndex = playing
    ? steps.findIndex((step) => step.key === playing.key)
    : -1;
  const nextKey = playing ? (steps[playingIndex + 1]?.key ?? null) : null;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () => {
        if (!playing.notice) {
          // 最後の画面まで見せたら、そこで止める。
          if (!nextKey) {
            finishRef.current(playing.key);
            return;
          }
          setPlaying({
            key: playing.key,
            notice: true,
            endsAt: Date.now() + ADVANCE_NOTICE_MS,
          });
          return;
        }
        if (nextKey) setPlaying({ key: nextKey, notice: false, endsAt: 0 });
      },
      playing.notice ? ADVANCE_NOTICE_MS : BOARD_SAMPLE_SCENE_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, nextKey]);

  if (!scene) return null;

  return (
    <section
      ref={rootRef}
      aria-label={t("title")}
      className={className ? `${styles.sample} ${className}` : styles.sample}
      data-fit={fit}
    >
      <div className={fit ? styles.stage : undefined}>
        <BoardSampleStage
          fit={fit}
          picture={{ shape: "flow", scene }}
          label={t("aria", { step: stepName(scene.key) })}
          testId="flow-board-sample"
          overlay={(scale) =>
            playing?.notice ? (
              <div
                className={styles.notice}
                style={{
                  width: BOARD_SAMPLE_STAGE_WIDTH,
                  transform: `scale(${scale})`,
                }}
              >
                <SkippedStepsProvider
                  skippedSteps={skippedSteps}
                  flowSteps={flowSteps}
                >
                  <AdvanceNoticeBand
                    cause="timer"
                    phase={{
                      kind: "step",
                      phase: scene.phase,
                      step:
                        steps.find((step) => step.key === scene.key)?.step ??
                        Number(scene.key.split("-")[1]),
                    }}
                    endsAt={playing.endsAt}
                    serverOffsetMs={0}
                    stop={{ kind: "hold", onStop: stop }}
                  />
                </SkippedStepsProvider>
              </div>
            ) : null
          }
        />
      </div>
      <div className={styles.controls}>
        {/* 印は Tab で1回だけ止まり、矢印キーで隣へ移る。狭い幅では行ごとに見本が入るので、
            印ごとに止まると作るボタンまでの Tab が行の数×印の数に増える。 */}
        <div className={styles.dots}>
          {steps.map((step, index) => {
            const current = step.key === shownKey;
            const choose = (key: string) => {
              setPlaying(null);
              if (onSelectKeepingFocus) onSelectKeepingFocus(key, "dot");
              else onSelect(key);
            };
            return (
              <Hint key={step.key} label={stepName(step.key)}>
                <button
                  type="button"
                  className={styles.dot}
                  data-kind={step.kind}
                  data-sample-dot={step.key}
                  aria-pressed={current}
                  aria-label={t("show", { step: stepName(step.key) })}
                  tabIndex={current || (index === 0 && !shownInSteps) ? 0 : -1}
                  onClick={() => choose(step.key)}
                  onKeyDown={(event) => {
                    // Alt+← の「戻る」などブラウザの操作は奪わない。
                    if (
                      event.altKey ||
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey
                    )
                      return;
                    const target = dotKeyTarget(event.key, index, steps.length);
                    // 端で動かないキーでは、通しで見るを止めない。
                    if (target === index) return;
                    const next = target === null ? undefined : steps[target];
                    if (!next) return;
                    event.preventDefault();
                    choose(next.key);
                    // 広い幅では同じ印の並びが残るので、その場で隣の印へ移す。
                    // 狭い幅で見本が別の行へ移るときは onSelectKeepingFocus が移った先へ渡す。
                    const sibling =
                      event.currentTarget.parentElement?.querySelector<HTMLElement>(
                        `[data-sample-dot="${next.key}"]`,
                      );
                    sibling?.focus();
                  }}
                />
              </Hint>
            );
          })}
        </div>
        {fit ? (
          // 読み上げでは、絵の名前と印がステップ名を持っている。
          <span aria-hidden="true" className={styles.current}>
            {stepName(scene.key)}
          </span>
        ) : null}
        {playing ? (
          <button
            type="button"
            className={styles.play}
            data-sample-play
            onClick={stop}
          >
            <Pause aria-hidden="true" className="size-4" />
            {t("stop")}
          </button>
        ) : (
          <button
            type="button"
            className={styles.play}
            data-sample-play
            onClick={() => {
              const first = steps[0];
              if (first)
                setPlaying({ key: first.key, notice: false, endsAt: 0 });
            }}
          >
            <Play aria-hidden="true" className="size-4" />
            {t("play")}
          </button>
        )}
      </div>
    </section>
  );
}

/** 印の並びで、押したキーが移す先の位置。移さないキーは null。 */
function dotKeyTarget(
  key: string,
  index: number,
  count: number,
): number | null {
  if (key === "ArrowRight" || key === "ArrowDown")
    return Math.min(index + 1, count - 1);
  if (key === "ArrowLeft" || key === "ArrowUp") return Math.max(index - 1, 0);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
