"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { type BoardBranch, descendantsOf } from "@/contracts/board-branch";
import type { MindMapDropIntent } from "../logic/mind-map-drop";
import {
  MIND_MAP_MOTION_STYLE,
  useTweenedBoxes,
} from "../logic/mind-map-motion";
import styles from "./board-branches.module.css";

/** 盤面に描いている付箋の位置と大きさ（ふきだし型は本文で幅が変わる）。 */
export type BranchNote = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

// 枝の線は付箋より下（付箋に隠れてよい）、たたむボタンは付箋より上に置く。
const BRANCH_LINE_Z_INDEX = 0;
const BRANCH_TOGGLE_Z_INDEX = 2_147_482_000;
// 掴んだ付箋を離す先の線・輪は、掴んで手前に出した付箋よりも上に描く。盤面は付箋の後にこれを置くので、
// 掴んだ付箋の高さ（room-board-canvas.tsx の TEMPORARY_FRONT_Z_INDEX）と同じ値にする。片方だけ変えない。
const DROP_PREVIEW_Z_INDEX = 2_147_483_647;
// 線は親の付箋の右端から結び目まで真っすぐ出て、結び目から子へ曲がる。たたむボタンは結び目の上に載せ、
// 線が付箋とボタンのところで切れて見えないようにする（board-branches.module.css の .toggle・.grow と合わせる）。
/** 付箋の右端から、線の結び目（たたむボタンの真ん中）までの長さ。 */
export const BRANCH_KNOT = 18;
/** 線の端を付箋の下へもぐらせる長さ。拡大・縮小しても付箋と線のあいだにすき間を作らない。 */
export const BRANCH_TUCK = 2;

function anchors(note: BranchNote) {
  return {
    right: { x: note.x + note.width, y: note.y + note.height / 2 },
    left: { x: note.x, y: note.y + note.height / 2 },
  };
}

/** 付箋の右端から結び目までの、真っすぐな短い線。 */
function stemPath(from: { x: number; y: number }): string {
  return `M${from.x - BRANCH_TUCK} ${from.y}H${from.x + BRANCH_KNOT}`;
}

/** 親の結び目から子の左の真ん中へ、横にふくらむ曲線。子の端は付箋の下へ少しもぐらせる。 */
function curvePath(
  from: { x: number; y: number },
  to: { x: number; y: number },
): string {
  const knot = from.x + BRANCH_KNOT;
  const end = to.x + BRANCH_TUCK;
  const bend = Math.max(16, Math.abs(end - knot) / 2);
  return `M${knot} ${from.y}C${knot + bend} ${from.y} ${end - bend} ${to.y} ${end} ${to.y}`;
}

/** 親の右の真ん中から結び目まで真っすぐ出て、そこから子の左の真ん中まで続く 1 本の線。 */
export function branchPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
): string {
  return `${stemPath(from)}${curvePath(from, to).replace(/^M[^C]*/, "")}`;
}

// フリーボードの枝の線。盤面（ワールド座標）の層に置き、見えている付箋どうしだけを結ぶ。
export function BoardBranchLines({
  notes,
  branches,
  colorful = false,
  animate = false,
  entering,
  dimmed,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  /** この子への線を薄くする（掴んだ付箋を別の付箋へつなぎ直そうとしている間）。 */
  dimmed?: string;
  /** 根から出る枝ごとに色を変え、その先の枝は同じ色を受け継ぐ（マインドマップ）。 */
  colorful?: boolean;
  /** 付箋が並び直したら、線も同じ時間をかけて移る（マインドマップ）。 */
  animate?: boolean;
  /** 新しく出た付箋。その付箋への線を、付箋と一緒にふわっと出す。 */
  entering?: ReadonlySet<string>;
}) {
  const shown = useTweenedBoxes(notes, animate);
  const byId = new Map(shown.map((note) => [note.id, note]));
  const colors = colorful ? branchColors(branches) : null;
  const lines = branches.flatMap((branch) => {
    const parent = byId.get(branch.parentId);
    const child = byId.get(branch.childId);
    return parent && child
      ? [
          {
            id: branch.childId,
            color: colors?.get(branch.childId),
            d: curvePath(anchors(parent).right, anchors(child).left),
          },
        ]
      : [];
  });
  // 親の付箋の端から結び目までの短い線は、親ごとに 1 本だけ描く（子をたたんでいても描く）。
  const parents = new Set(branches.map((branch) => branch.parentId));
  const stubs = [...parents].flatMap((id) => {
    const note = byId.get(id);
    return note
      ? [
          {
            id,
            d: stemPath(anchors(note).right),
            color: parentColor(colors, branches, id),
          },
        ]
      : [];
  });
  if (lines.length === 0 && stubs.length === 0) return null;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      width={1}
      height={1}
      style={{ zIndex: BRANCH_LINE_Z_INDEX }}
    >
      {stubs.map((stub) => (
        <path
          key={`stem:${stub.id}`}
          data-testid="board-branch-stem"
          data-branch-parent={stub.id}
          d={stub.d}
          className={styles.line}
          style={lineColorStyle(stub.color)}
        />
      ))}
      {lines.map((line) => (
        <path
          key={line.id}
          data-testid="board-branch"
          data-branch-child={line.id}
          data-branch-color={line.color}
          data-entering={entering?.has(line.id) || undefined}
          data-dimmed={dimmed === line.id || undefined}
          d={line.d}
          className={styles.line}
          style={{
            ...lineColorStyle(line.color),
            ...(entering?.has(line.id) ? MIND_MAP_MOTION_STYLE : {}),
          }}
        />
      ))}
    </svg>
  );
}

/**
 * マインドマップで掴んだ付箋を今離したら何をするかを、盤面に先に見せる。
 * 並べ替えは入る所に線を、つなぎ直しはつなぐ先の輪と、つなぐ先から掴んだ付箋への下書きの線を出す。
 * 色は選択（操作）の色。下書きの線は破線にして、色だけに頼らない。
 */
export function MindMapDropPreview({
  intent,
  target,
  bubble = false,
}: {
  intent: MindMapDropIntent | null;
  /** つなぎ直す先の付箋（盤面に描いている位置と大きさ）。 */
  target: BranchNote | null;
  /** 付箋が吹き出しなら、輪も丸くする。 */
  bubble?: boolean;
}) {
  if (!intent) return null;
  if (intent.kind === "reorder")
    return (
      <div
        aria-hidden="true"
        data-testid="mind-map-insert-line"
        className={styles.insertLine}
        style={{
          left: intent.line.x,
          top: intent.line.y,
          width: intent.line.width,
          zIndex: DROP_PREVIEW_Z_INDEX,
        }}
      />
    );
  return (
    <>
      {target ? (
        <div
          aria-hidden="true"
          data-testid="mind-map-drop-target"
          data-bubble={bubble || undefined}
          className={styles.dropTarget}
          style={{
            left: target.x,
            top: target.y,
            width: target.width,
            height: target.height,
            zIndex: DROP_PREVIEW_Z_INDEX,
          }}
        />
      ) : null}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
        style={{ zIndex: DROP_PREVIEW_Z_INDEX }}
      >
        <path
          data-testid="mind-map-drop-line"
          className={styles.dropLine}
          d={branchPath(intent.from, intent.to)}
        />
      </svg>
    </>
  );
}

/** 子への線がみな同じ色なら、その色（結び目のボタン・たたんだ付箋の短い線に使う）。 */
function parentColor(
  colors: ReadonlyMap<string, number> | null,
  branches: readonly BoardBranch[],
  parentId: string,
): number | undefined {
  if (!colors) return undefined;
  const found = new Set(
    branches
      .filter((branch) => branch.parentId === parentId)
      .map((branch) => colors.get(branch.childId)),
  );
  return found.size === 1 ? [...found][0] : undefined;
}

const lineColorStyle = (color: number | undefined): CSSProperties =>
  color === undefined
    ? {}
    : ({ "--branch-line": `var(--ib-color-branch-${color})` } as CSSProperties);

// 枝の色の数（DESIGN.md の branch-1〜6）。
const BRANCH_COLOR_COUNT = 6;

/**
 * 根（親のない付箋）から出る枝に、上から順に 1〜6 の色を振り、その先の枝は同じ色を受け継ぐ。
 * 誰の画面でも同じ並びから決まるので、同じ色になる。
 */
function branchColors(branches: readonly BoardBranch[]): Map<string, number> {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  // 枝の並びの順（兄弟の上からの順）で振る。掴んで動かしている間は並びが変わらないので、色も変わらない。
  const firstOf = new Map<string, string[]>();
  for (const { parentId, childId } of branches)
    if (!parentOf.has(parentId))
      firstOf.set(parentId, [...(firstOf.get(parentId) ?? []), childId]);
  const colorOfFirst = new Map<string, number>();
  for (const children of firstOf.values())
    for (const [index, id] of children.entries())
      colorOfFirst.set(id, (index % BRANCH_COLOR_COUNT) + 1);
  const colors = new Map<string, number>();
  for (const { childId } of branches) {
    // 根のすぐ下の付箋までさかのぼる。輪になった枝では止める。
    let current = childId;
    const seen = new Set<string>();
    while (!colorOfFirst.has(current) && !seen.has(current)) {
      seen.add(current);
      const parent = parentOf.get(current);
      if (parent === undefined) break;
      current = parent;
    }
    const color = colorOfFirst.get(current);
    if (color !== undefined) colors.set(childId, color);
  }
  return colors;
}

// 子のある付箋の右に出す、枝をたたむ・広げるボタン。たたむのは押した人の画面だけ。
export function BoardBranchToggles({
  notes,
  branches,
  collapsed,
  onToggle,
  animate = false,
  colorful = false,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  collapsed: ReadonlySet<string>;
  onToggle: (noteId: string) => void;
  /** 線と同じ色で縁取る（マインドマップ）。 */
  colorful?: boolean;
  /** 付箋が並び直したら、ボタンも同じ時間をかけて移る（マインドマップ）。 */
  animate?: boolean;
}) {
  const t = useTranslations("app.freeBoard.branch");
  const parents = new Set(branches.map((branch) => branch.parentId));
  const toggles = notes.filter((note) => parents.has(note.id));
  if (toggles.length === 0) return null;
  const colors = colorful ? branchColors(branches) : null;
  return (
    <>
      {toggles.map((note) => {
        const isCollapsed = collapsed.has(note.id);
        const count = isCollapsed ? descendantsOf(branches, note.id).length : 0;
        const label = isCollapsed ? t("expand", { count }) : t("collapse");
        const { right } = anchors(note);
        return (
          <button
            key={note.id}
            type="button"
            data-board-native-control
            data-board-export="skip"
            className={styles.toggle}
            data-collapsed={isCollapsed}
            data-animate={animate}
            aria-label={label}
            aria-expanded={!isCollapsed}
            title={label}
            style={{
              left: right.x + BRANCH_KNOT,
              top: right.y,
              zIndex: BRANCH_TOGGLE_Z_INDEX,
              ...lineColorStyle(parentColor(colors, branches, note.id)),
              ...(animate ? MIND_MAP_MOTION_STYLE : {}),
            }}
            onClick={() => onToggle(note.id)}
          >
            {isCollapsed ? <span aria-hidden="true">{count}</span> : null}
          </button>
        );
      })}
    </>
  );
}

// 付箋の右端に出す、子の書きかけを出す＋。選んだ付箋と、指している付箋にだけ見せる。
// 子のある付箋では右の真ん中にたたむボタンがあるので、その右（子との間）に置き、
// 押せる範囲どうしを重ねない。キーボードは付箋の Tab で足すので、Tab では止めない。
export function BranchGrowHandle({
  hasChildren,
  visible,
  onGrow,
  onLinkPointerDown,
}: {
  hasChildren: boolean;
  visible: boolean;
  onGrow: () => void;
  /** ＋を押し始めた。そのまま引くと、離した先の付箋を子としてつなぐ（盤面が受け持つ）。 */
  onLinkPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const t = useTranslations("app.freeBoard.branch");
  return (
    <button
      type="button"
      tabIndex={-1}
      data-board-native-control
      data-board-export="skip"
      data-visible={visible}
      data-beside-toggle={hasChildren}
      // 指したときだけ見える＋は読み上げに出さない（キーボードは付箋の Tab で足す）。
      aria-hidden={!visible}
      className={styles.grow}
      aria-label={t("grow")}
      title={t("grow")}
      onPointerDown={(event) => {
        event.stopPropagation();
        onLinkPointerDown?.(event);
      }}
      onClick={onGrow}
    >
      <Plus aria-hidden="true" />
    </button>
  );
}
