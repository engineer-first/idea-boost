"use client";

import { Pause, Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_IDEA_MAP_SETTINGS } from "@/contracts/idea-map-settings";
import type { FlowStep, PhaseNumber } from "@/contracts/room-flow";
import type { NoteColor } from "@/contracts/room-protocol";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { DotVoteStickerImage } from "@/features/dot-vote";
import { NoteGroupCard, StickyNote } from "@/features/notes";
import {
  type BoardSampleScene,
  boardSampleSceneAt,
} from "../logic/board-sample-scene";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import { useElementWidth } from "../logic/use-element-width";
import { usePrefersReducedMotion } from "../logic/use-prefers-reduced-motion";
import { AdvanceNoticeBand } from "./advance-notice-band";
import styles from "./flow-board-sample.module.css";
import { SkippedStepsProvider } from "./skipped-steps-context";

// 流れを組み立てる画面で、選んだステップの「ルームの画面」を本物の付箋・シール・スタンプで見せる見本。
// 並びから外したステップの印は付かない（投票を外すと決定に票が無い、など）。付箋に人の名前は入れない。
// 「通しで見る」では、ステップの間に本物と同じ予告の帯（まって！）を挟んで画面を切り替える。

// 見本の盤面の論理的な大きさ。枠の幅に合わせて縮めて描く。
const STAGE_WIDTH = 720;
const STAGE_HEIGHT = 440;
const NOTE_WIDTH = 160;
const NOTE_HEIGHT = 112;
// 通しで見るときに、1 つの画面を見せる時間と予告の帯を出す時間。
export const BOARD_SAMPLE_SCENE_MS = 2600;
export const BOARD_SAMPLE_NOTICE_MS = 3000;

const PHASE_COLORS = {
  1: "yellow",
  2: "pink",
  3: "cyan",
} as const satisfies Record<PhaseNumber, NoteColor>;

type Point = { x: number; y: number };
// 共有した付箋の置き場所。グループ・2軸の画面ではそれぞれの形に寄せる。
const SHARED: readonly Point[] = [
  { x: 40, y: 48 },
  { x: 280, y: 32 },
  { x: 520, y: 64 },
  { x: 128, y: 260 },
  { x: 400, y: 248 },
];
const GROUPED: readonly Point[] = [
  { x: 44, y: 76 },
  { x: 236, y: 76 },
  { x: 44, y: 296 },
  { x: 236, y: 296 },
  { x: 520, y: 188 },
];
const GROUP_FRAMES = [
  { id: "a", x: 28, y: 60, width: 384, height: 144, hue: 210 },
  { id: "b", x: 28, y: 280, width: 384, height: 144, hue: 30 },
] as const;
const MAPPED: readonly Point[] = [
  { x: 424, y: 36 },
  { x: 132, y: 56 },
  { x: 508, y: 268 },
  { x: 72, y: 284 },
  { x: 268, y: 156 },
];
// 票のシール。付箋の順番ごとに、主観・客観の票をいくつ付けるか。
const VOTES: readonly (readonly ("subjective" | "objective")[])[] = [
  ["subjective", "subjective", "objective"],
  [],
  ["subjective"],
  ["objective"],
  [],
];
const NOTE_COUNT = SHARED.length;

function placementOf(scene: BoardSampleScene): readonly Point[] {
  if (scene.mapped) return MAPPED;
  if (scene.grouped) return GROUPED;
  return SHARED;
}

export type FlowBoardSampleProps = {
  // 並んでいるステップ（外したステップは含めない）。
  steps: readonly FlowStep[];
  skippedSteps: SkippedSteps;
  selected: string;
  onSelect: (key: string) => void;
  // 押したボタンが見本ごと別の所へ移りうる選び方（印・止める）。移った先の同じボタンへ
  // フォーカスを渡せるよう、どのボタンかも渡す。渡さなければ onSelect を使う。
  onSelectKeepingFocus?: (key: string, target: "dot" | "play") => void;
  // 通しで見ている間に映しているステップ。止まっているときは null。
  onPlayingChange?: (key: string | null) => void;
  stepName: (key: string) => string;
  className?: string;
};

export function FlowBoardSample({
  steps,
  skippedSteps,
  selected,
  onSelect,
  onSelectKeepingFocus,
  onPlayingChange,
  stepName,
  className,
}: FlowBoardSampleProps) {
  const t = useTranslations("app.boardSample");
  const locale = useLocale();
  const reducedMotion = usePrefersReducedMotion();
  // 枠の幅に合わせて盤面を縮める。
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const frameWidth = useElementWidth(frame);
  const scale = frameWidth > 0 ? frameWidth / STAGE_WIDTH : 0.6;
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
            endsAt: Date.now() + BOARD_SAMPLE_NOTICE_MS,
          });
          return;
        }
        if (nextKey) setPlaying({ key: nextKey, notice: false, endsAt: 0 });
      },
      playing.notice ? BOARD_SAMPLE_NOTICE_MS : BOARD_SAMPLE_SCENE_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, nextKey]);

  // 決定の画面に入ってから押す。本物と同じはんこの動きを見せる。
  const [stamped, setStamped] = useState<string | null>(null);
  const sceneKey = scene?.key ?? "";
  const decided = scene?.decided ?? false;
  useEffect(() => {
    if (!decided) {
      setStamped(null);
      return;
    }
    if (reducedMotion) {
      setStamped(sceneKey);
      return;
    }
    setStamped(null);
    const timer = setTimeout(() => setStamped(sceneKey), 450);
    return () => clearTimeout(timer);
  }, [decided, sceneKey, reducedMotion]);

  if (!scene) return null;
  const color = PHASE_COLORS[scene.phase];
  const texts = t.raw(`notes.${scene.phase}`) as string[];
  const positions = placementOf(scene);
  const axes = resolveIdeaMapAxisLabels(
    DEFAULT_IDEA_MAP_SETTINGS,
    locale === "en" ? "en" : "ja",
  );
  const isStamped = stamped === scene.key;

  return (
    <section
      ref={rootRef}
      aria-label={t("title")}
      className={className ? `${styles.sample} ${className}` : styles.sample}
    >
      <div
        ref={setFrame}
        className={styles.frame}
        style={{ height: STAGE_HEIGHT * scale }}
      >
        <div
          role="img"
          aria-label={t("aria", { step: stepName(scene.key) })}
          className={styles.stage}
          data-testid="flow-board-sample"
          data-scene={scene.key}
          data-mapped={scene.mapped || undefined}
          data-decided={isStamped || undefined}
          data-reduced-motion={reducedMotion || undefined}
          style={{
            width: STAGE_WIDTH,
            height: STAGE_HEIGHT,
            transform: `scale(${scale})`,
          }}
        >
          {scene.shared ? (
            <>
              {scene.mapped ? (
                <div aria-hidden="true" className={styles.axes}>
                  <span className={styles.axisX} />
                  <span className={styles.axisY} />
                  <span className={styles.axisLabelY}>{axes.y}</span>
                  <span className={styles.axisLabelX}>{axes.x}</span>
                </div>
              ) : null}
              {scene.grouped && !scene.mapped
                ? GROUP_FRAMES.map((frame) => (
                    <NoteGroupCard
                      key={frame.id}
                      group={{ ...frame, name: t(`groups.${frame.id}`) }}
                      name={t(`groups.${frame.id}`)}
                      canGroupNote={false}
                      onUpdateName={() => {}}
                    />
                  ))
                : null}
              {Array.from({ length: NOTE_COUNT }, (_, index) => {
                const position = positions[index];
                const votes = scene.voted ? VOTES[index] : [];
                return (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: 見本の付箋は順番が鍵。
                    key={index}
                    data-testid="sample-note"
                    className={styles.note}
                    style={{ left: position.x, top: position.y }}
                  >
                    <StickyNote
                      noteId={`board-sample-${index}`}
                      color={color}
                      width={NOTE_WIDTH}
                      height={NOTE_HEIGHT}
                      isDecided={index === 0 && isStamped}
                      className={styles.noteBody}
                    >
                      {texts[index]}
                    </StickyNote>
                    {votes.length > 0 ? (
                      <span className={styles.votes}>
                        {votes.map((kind, voteIndex) => (
                          <DotVoteStickerImage
                            // biome-ignore lint/suspicious/noArrayIndexKey: 同じ種類のシールを並べる。
                            key={voteIndex}
                            kind={kind}
                            size="result"
                          />
                        ))}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </>
          ) : (
            <div className={styles.mine}>
              <div className={styles.mineHeading}>
                <span className={styles.mineTitle}>{t("mine")}</span>
                <span className={styles.mineHint}>{t("mineHint")}</span>
              </div>
              <div className={styles.mineField}>{t("writeField")}</div>
              <div className={styles.mineNotes}>
                {texts.slice(0, 3).map((text, index) => (
                  <StickyNote
                    // biome-ignore lint/suspicious/noArrayIndexKey: 見本の付箋は順番が鍵。
                    key={index}
                    noteId={`board-sample-mine-${index}`}
                    color={color}
                    width={NOTE_WIDTH}
                    height={NOTE_HEIGHT}
                    className={styles.noteBody}
                  >
                    {text}
                  </StickyNote>
                ))}
              </div>
            </div>
          )}
        </div>
        {playing?.notice ? (
          <div
            className={styles.notice}
            style={{ width: STAGE_WIDTH, transform: `scale(${scale})` }}
          >
            <SkippedStepsProvider skippedSteps={skippedSteps}>
              <AdvanceNoticeBand
                cause="timer"
                phase={{
                  kind: "step",
                  phase: scene.phase,
                  step: Number(scene.key.split("-")[1]),
                }}
                endsAt={playing.endsAt}
                durationMs={BOARD_SAMPLE_NOTICE_MS}
                serverOffsetMs={0}
                stop={{ kind: "hold", onStop: stop }}
              />
            </SkippedStepsProvider>
          </div>
        ) : null}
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
              <button
                key={step.key}
                type="button"
                className={styles.dot}
                data-kind={step.kind}
                data-sample-dot={step.key}
                aria-pressed={current}
                aria-label={t("show", { step: stepName(step.key) })}
                title={stepName(step.key)}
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
            );
          })}
        </div>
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
