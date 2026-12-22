"use client";

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { DEFAULT_IDEA_MAP_SETTINGS } from "@/contracts/idea-map-settings";
import type { NoteStyle } from "@/contracts/note-style";
import type { PhaseNumber } from "@/contracts/room-flow";
import type { NoteColor } from "@/contracts/room-protocol";
import { DotVoteSticker } from "@/features/dot-vote";
import { bubbleNoteSize, NoteGroupCard, StickyNote } from "@/features/notes";
import type { BoardSampleScene } from "../logic/board-sample-scene";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import { useElementWidth } from "../logic/use-element-width";
import { usePrefersReducedMotion } from "../logic/use-prefers-reduced-motion";
import styles from "./board-sample-stage.module.css";

// 盤面の見本の絵。ルームの盤面を本物の付箋・グループの枠・票のシール・決定のはんこで描き、
// 枠の幅に合わせて縮める。流れのステップの画面のほか、フリーボードとマインドマップの形も描く。
// 付箋に人の名前は入れない。

// 見本の盤面の論理的な大きさ。枠の幅に合わせて縮めて描く。
export const BOARD_SAMPLE_STAGE_WIDTH = 720;
const STAGE_HEIGHT = 440;
const NOTE_WIDTH = 160;
const NOTE_HEIGHT = 112;
// 付箋の文字の大きさ。module.css の .noteBody とそろえる。
const NOTE_FONT_SIZE = 18;

// フェーズの付箋の色。ホームの流れの表も、盤面の付箋と同じ色で段を塗る。
export const BOARD_SAMPLE_PHASE_COLORS = {
  1: "yellow",
  2: "pink",
  3: "cyan",
} as const satisfies Record<PhaseNumber, NoteColor>;

type Point = { x: number; y: number };
// 置き場所は transform で動かす。left / top を動かすと、送るたびに画面の配置を計算し直す。
const placeAt = ({ x, y }: Point) => ({
  transform: `translate(${x}px, ${y}px)`,
});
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
// 投票の途中に見える、自分の票。VOTES の 1 枚目の付箋の主観の票のうちの 1 つ。
const OWN_VOTES: (typeof VOTES)[number] = ["subjective"];
const NOTE_COUNT = SHARED.length;

// フリーボード：流れを決めず、色の違う付箋を散らす。
const FREE_NOTES = [
  { key: "1", color: "yellow", x: 72, y: 64 },
  { key: "2", color: "pink", x: 472, y: 40 },
  { key: "3", color: "cyan", x: 280, y: 264 },
] as const;
// マインドマップ：真ん中のテーマから右へ 3 本の枝を伸ばす。
const MIND_CENTER = { x: 56, y: 164 };
const MIND_BRANCHES = [
  { key: "1", x: 480, y: 16 },
  { key: "2", x: 480, y: 164 },
  { key: "3", x: 480, y: 312 },
] as const;

function placementOf(scene: BoardSampleScene): readonly Point[] {
  if (scene.mapped) return MAPPED;
  if (scene.grouped) return GROUPED;
  return SHARED;
}

export type BoardSamplePicture =
  | { shape: "flow"; scene: BoardSampleScene }
  // 付箋の形を渡さなければ付箋で描く。
  | { shape: "free"; noteStyle?: NoteStyle }
  | { shape: "mindmap" };

export type BoardSampleStageProps = {
  picture: BoardSamplePicture;
  // 絵の読み上げの名前。
  label: string;
  testId?: string;
  // 投票の途中。盤面と同じく、ほかの人の票と数を出さず、自分の 1 票だけを見せる。
  voting?: boolean;
  // 盤面の上に重ねるもの（予告の帯など）。盤面と同じ倍率を渡す。
  overlay?: (scale: number) => ReactNode;
  // home：ホームの PC の幅では、枠と地を持たずにページの盤面の上へ直接置き、置き場所の幅と高さの
  // 両方に収める（親は container-type: size にする）。狭い幅ではほかと同じ枠で見せる。
  // board：流れを組み立てる画面の左。親を満たす枠の中で同じように収める。広い画面だけで使う。
  fit?: "home" | "board";
  // 絵の外側（role="img" の要素）に付ける data 属性。
  data?: Record<`data-${string}`, string | undefined>;
};

export function BoardSampleStage({
  picture,
  label,
  testId,
  voting = false,
  overlay,
  fit,
  data,
}: BoardSampleStageProps) {
  const t = useTranslations("app.boardSample");
  const locale = useLocale();
  const reducedMotion = usePrefersReducedMotion();
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const frameWidth = useElementWidth(frame);
  const scale = frameWidth > 0 ? frameWidth / BOARD_SAMPLE_STAGE_WIDTH : 0.6;

  // 決定の画面に入ってから押す。本物と同じはんこの動きを見せる。
  const scene = picture.shape === "flow" ? picture.scene : null;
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
  const isStamped = scene !== null && stamped === scene.key;

  return (
    <div ref={setFrame} className={styles.frame} data-fit={fit}>
      <div
        {...data}
        role="img"
        aria-label={label}
        className={styles.stage}
        data-testid={testId}
        data-shape={picture.shape}
        data-scene={scene?.key}
        data-mapped={scene?.mapped || undefined}
        data-decided={isStamped || undefined}
        data-reduced-motion={reducedMotion || undefined}
        style={{
          width: BOARD_SAMPLE_STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `scale(${scale})`,
        }}
      >
        {picture.shape === "free" ? (
          FREE_NOTES.map((note) => {
            const text = t(`free.${note.key}`);
            const bubble =
              picture.noteStyle === "bubble"
                ? bubbleNoteSize(text, NOTE_FONT_SIZE, { bottomSpace: 8 })
                : null;
            return (
              <div key={note.key} className={styles.note} style={placeAt(note)}>
                <StickyNote
                  noteId={`board-sample-free-${note.key}`}
                  color={note.color}
                  shape={bubble ? "bubble" : "sticky"}
                  width={bubble?.width ?? NOTE_WIDTH}
                  height={bubble?.height ?? NOTE_HEIGHT}
                  className={bubble ? styles.bubbleBody : styles.noteBody}
                >
                  {text}
                </StickyNote>
              </div>
            );
          })
        ) : picture.shape === "mindmap" ? (
          <>
            <svg
              aria-hidden="true"
              className={styles.branches}
              viewBox={`0 0 ${BOARD_SAMPLE_STAGE_WIDTH} ${STAGE_HEIGHT}`}
            >
              {MIND_BRANCHES.map((branch) => (
                <path
                  key={branch.key}
                  d={`M ${MIND_CENTER.x + NOTE_WIDTH} ${MIND_CENTER.y + NOTE_HEIGHT / 2} C ${
                    MIND_CENTER.x + NOTE_WIDTH + 120
                  } ${MIND_CENTER.y + NOTE_HEIGHT / 2}, ${branch.x - 120} ${
                    branch.y + NOTE_HEIGHT / 2
                  }, ${branch.x} ${branch.y + NOTE_HEIGHT / 2}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                />
              ))}
            </svg>
            <div className={styles.note} style={placeAt(MIND_CENTER)}>
              <StickyNote
                noteId="board-sample-mind-center"
                color="yellow"
                width={NOTE_WIDTH}
                height={NOTE_HEIGHT}
                className={styles.noteBody}
              >
                {t("mindMap.center")}
              </StickyNote>
            </div>
            {MIND_BRANCHES.map((branch) => (
              <div
                key={branch.key}
                className={styles.note}
                style={placeAt(branch)}
              >
                <StickyNote
                  noteId={`board-sample-mind-${branch.key}`}
                  color="yellow"
                  width={NOTE_WIDTH}
                  height={NOTE_HEIGHT}
                  className={styles.noteBody}
                >
                  {t(`mindMap.${branch.key}`)}
                </StickyNote>
              </div>
            ))}
          </>
        ) : scene ? (
          <FlowScene
            scene={scene}
            voting={voting}
            isStamped={isStamped}
            t={t}
            locale={locale}
          />
        ) : null}
      </div>
      {overlay?.(scale)}
    </div>
  );
}

function FlowScene({
  scene,
  voting,
  isStamped,
  t,
  locale,
}: {
  scene: BoardSampleScene;
  voting: boolean;
  isStamped: boolean;
  t: ReturnType<typeof useTranslations<"app.boardSample">>;
  locale: string;
}) {
  const color = BOARD_SAMPLE_PHASE_COLORS[scene.phase];
  const texts = t.raw(`notes.${scene.phase}`) as string[];
  if (!scene.shared)
    return (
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
    );
  const positions = placementOf(scene);
  const axes = resolveIdeaMapAxisLabels(
    DEFAULT_IDEA_MAP_SETTINGS,
    locale === "en" ? "en" : "ja",
  );
  return (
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
        const votes = !scene.voted
          ? []
          : voting
            ? index === 0
              ? OWN_VOTES
              : []
            : VOTES[index];
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: 見本の付箋は順番が鍵。
            key={index}
            data-testid="sample-note"
            className={styles.note}
            data-decided={(index === 0 && isStamped) || undefined}
            style={placeAt(position)}
          >
            <StickyNote
              noteId={`board-sample-${index}`}
              color={color}
              width={NOTE_WIDTH}
              height={NOTE_HEIGHT}
              isDecided={index === 0 && isStamped}
              className={styles.noteBody}
              // 盤面と同じく、票は付箋の角に枠をまたいで貼る札で見せる。
              voteBadge={
                votes.length > 0 ? (
                  <span className={styles.votes}>
                    {(["subjective", "objective"] as const)
                      .filter((kind) => votes.includes(kind))
                      .map((kind) => (
                        <DotVoteSticker
                          key={kind}
                          kind={kind}
                          phase={3}
                          count={votes.filter((vote) => vote === kind).length}
                          state={voting ? "confirmed" : "result"}
                          jitterSeed={`board-sample-${index}`}
                        />
                      ))}
                  </span>
                ) : null
              }
            >
              {texts[index]}
            </StickyNote>
          </div>
        );
      })}
    </>
  );
}
