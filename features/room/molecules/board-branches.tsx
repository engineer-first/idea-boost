"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
} from "react";
import { Hint } from "@/components/ui/tooltip";
import {
  type BoardBranch,
  type BoardBranchSide,
  descendantsOf,
} from "@/contracts/board-branch";
import type { MindMapDropIntent } from "../logic/mind-map-drop";
import {
  MIND_MAP_MOTION_STYLE,
  useTweenedBoxes,
} from "../logic/mind-map-motion";
import { BRANCH_DRAFT_ID } from "../logic/use-branch-drafts";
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

type Side = BoardBranchSide;
type Point = { x: number; y: number };

/** 付箋の、枝が出る側の端の真ん中（左へ伸びる枝は左端）。 */
function edgeOf(note: BranchNote, side: Side): Point {
  return {
    x: side === "left" ? note.x : note.x + note.width,
    y: note.y + note.height / 2,
  };
}
const step = (side: Side) => (side === "left" ? -1 : 1);

/** 付箋の端から結び目までの、真っすぐな短い線。付箋側の端は付箋の下へもぐらせる。 */
function stemPath(from: Point, side: Side = "right"): string {
  const d = step(side);
  return `M${from.x - d * BRANCH_TUCK} ${from.y}H${from.x + d * BRANCH_KNOT}`;
}

/** 親の結び目から子の端の真ん中へ、横にふくらむ曲線。子の端は付箋の下へ少しもぐらせる。 */
function curvePath(from: Point, to: Point, side: Side = "right"): string {
  const d = step(side);
  const knot = from.x + d * BRANCH_KNOT;
  const end = to.x + d * BRANCH_TUCK;
  const bend = Math.max(16, Math.abs(end - knot) / 2);
  return `M${knot} ${from.y}C${knot + d * bend} ${from.y} ${end - d * bend} ${to.y} ${end} ${to.y}`;
}

/** 親の端の真ん中から結び目まで真っすぐ出て、そこから子の端の真ん中まで続く 1 本の線。 */
export function branchPath(
  from: Point,
  to: Point,
  side: Side = "right",
): string {
  return `${stemPath(from, side)}${curvePath(from, to, side).replace(/^M[^C]*/, "")}`;
}

/**
 * 付箋から子へ枝が伸びる向き。根のすぐ下の枝が根の左（left にある）なら、その先はみな左。
 * それ以外は右。輪になった枝では止める。
 */
export function sidesOf(
  branches: readonly BoardBranch[],
  left: ReadonlySet<string> | undefined,
): (childId: string) => Side {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  const known = new Map<string, Side>();
  return (childId) => {
    const cached = known.get(childId);
    if (cached) return cached;
    if (!left || left.size === 0) return "right";
    let current = childId;
    const seen = new Set<string>();
    // 根のすぐ下の付箋までさかのぼる。
    while (!seen.has(current)) {
      seen.add(current);
      const parent = parentOf.get(current);
      if (parent === undefined || !parentOf.has(parent)) break;
      current = parent;
    }
    const side: Side = left.has(current) ? "left" : "right";
    known.set(childId, side);
    return side;
  };
}

/**
 * 親から子へ伸ばして出す線を選ぶ。伸ばすのは、書きかけを出した時・たたんだ枝を広げた時・いる付箋どうしを
 * つないだ時・ほかの人が足した時だけ。部屋を開いた時と、自分の書きかけが送信中・届いた付箋へ
 * 入れ替わる時（線はもう伸びている）は伸ばさない。選んだ線は、消えるまで選んだままにする
 * （描き直すたびに伸ばし直さない）。
 */
function useDrawnLines(
  childIds: readonly string[],
  noteIds: readonly string[],
  entering: ReadonlySet<string> | undefined,
  enabled: boolean,
): ReadonlySet<string> {
  const before = useRef<{
    lines: ReadonlySet<string>;
    drawn: ReadonlySet<string>;
    seen: ReadonlySet<string>;
  } | null>(null);
  const last = before.current;
  const drawn = new Set(
    enabled && last
      ? childIds.filter(
          (id) =>
            last.drawn.has(id) ||
            (!last.lines.has(id) &&
              (id === BRANCH_DRAFT_ID ||
                last.seen.has(id) ||
                entering?.has(id))),
        )
      : [],
  );
  useEffect(() => {
    before.current = {
      lines: new Set(childIds),
      drawn,
      seen: new Set([...(before.current?.seen ?? []), ...noteIds]),
    };
  });
  return drawn;
}

// フリーボードの枝の線。盤面（ワールド座標）の層に置き、見えている付箋どうしだけを結ぶ。
export function BoardBranchLines({
  notes,
  branches,
  colorful = false,
  animate = false,
  entering,
  dimmed,
  left,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  /** 根の左へ伸ばした枝の子（マインドマップ）。その先の枝も左へ伸ばす。 */
  left?: ReadonlySet<string>;
  /** この子への線を薄くする（掴んだ付箋を別の付箋へつなぎ直そうとしている間）。 */
  dimmed?: string;
  /** 根から何段目かで線の色を変える（マインドマップ）。 */
  colorful?: boolean;
  /** 付箋が並び直したら、線も同じ時間をかけて移る（マインドマップ）。 */
  animate?: boolean;
  /** 新しく出た付箋（ほかの人が足した・戻した）。その付箋への線を伸ばして出す。 */
  entering?: ReadonlySet<string>;
}) {
  const shown = useTweenedBoxes(notes, animate);
  const byId = new Map(shown.map((note) => [note.id, note]));
  const colors = colorful ? branchColors(branches) : null;
  const sideOf = sidesOf(branches, left);
  const lines = branches.flatMap((branch) => {
    const parent = byId.get(branch.parentId);
    const child = byId.get(branch.childId);
    if (!parent || !child) return [];
    // マインドマップで掴んで親の反対側まで運んでいる間は、運んだ側から出す（線を親の裏へ回り込ませない）。
    // 自由に置く盤面（left を渡さない）は、置いた所によらず右から出す。
    const side: Side =
      left === undefined
        ? "right"
        : child.x + child.width <= parent.x
          ? "left"
          : child.x >= parent.x + parent.width
            ? "right"
            : sideOf(branch.childId);
    return [
      {
        id: branch.childId,
        color: colors?.get(branch.childId),
        d: curvePath(
          edgeOf(parent, side),
          edgeOf(child, side === "left" ? "right" : "left"),
          side,
        ),
      },
    ];
  });
  const drawn = useDrawnLines(
    lines.map((line) => line.id),
    notes.map((note) => note.id),
    entering,
    colorful,
  );
  // 親の付箋の端から結び目までの短い線は、親の伸びる側ごとに 1 本だけ描く（子をたたんでいても描く）。
  // 根は左右の両方に伸びることがある。
  const stems = new Map<string, { id: string; side: Side }>();
  for (const branch of branches) {
    const side = sideOf(branch.childId);
    stems.set(`${branch.parentId}:${side}`, { id: branch.parentId, side });
  }
  const stubs = [...stems.values()].flatMap(({ id, side }) => {
    const note = byId.get(id);
    return note
      ? [
          {
            key: `${id}:${side}`,
            id,
            d: stemPath(edgeOf(note, side), side),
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
          key={`stem:${stub.key}`}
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
          data-drawn={drawn.has(line.id) || undefined}
          pathLength={1}
          data-dimmed={dimmed === line.id || undefined}
          d={line.d}
          className={styles.line}
          style={lineColorStyle(line.color)}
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
          d={branchPath(intent.from, intent.to, intent.side)}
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

// 根から何段目かで振る枝の色（DESIGN.md の branch-1〜6）。浅い段ほど落ち着いた寒色にし、
// となりの段どうしは色みが大きく違う順に並べる。6 段を超えたら 1 段目の色から繰り返す。
const DEPTH_COLORS = [1, 3, 5, 6, 4, 2] as const;

/**
 * 根（親のない付箋）から何段目かで枝に色を振る。同じ段の枝は同じ色。
 * 誰の画面でも同じ枝の形から決まるので、同じ色になる。掴んで動かしても段は変わらないので色も変わらない。
 */
function branchColors(branches: readonly BoardBranch[]): Map<string, number> {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  const depths = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    // 根までさかのぼって数える。輪になった枝では止める。
    let depth = 0;
    let current = id;
    const seen = new Set<string>();
    while (parentOf.has(current) && !seen.has(current)) {
      seen.add(current);
      current = parentOf.get(current) as string;
      depth += 1;
    }
    depths.set(id, depth);
    return depth;
  };
  const colors = new Map<string, number>();
  for (const { childId } of branches) {
    const depth = depthOf(childId);
    colors.set(childId, DEPTH_COLORS[(depth - 1) % DEPTH_COLORS.length]);
  }
  return colors;
}

/**
 * たたむボタンを指している間、その付箋の＋を出したままにする。ボタンは付箋の外にあり、上へ動くと
 * 付箋を指していない扱いになるため、付箋に印を付けて board-branches.module.css の :hover と同じに扱う。
 */
function holdGrowHandle(noteId: string, held: boolean) {
  document
    .querySelector(`[data-board-note-id="${CSS.escape(noteId)}"]`)
    ?.toggleAttribute("data-grow-held", held);
}

/** 子のある付箋の、たたむボタンを載せる側。根で左右の両方に子があるときは右の結び目に載せる。 */
function toggleSidesOf(
  branches: readonly BoardBranch[],
  left: ReadonlySet<string> | undefined,
): (noteId: string) => Side {
  const sideOf = sidesOf(branches, left);
  return (id) =>
    branches.some(
      (branch) => branch.parentId === id && sideOf(branch.childId) === "right",
    )
      ? "right"
      : "left";
}

// 子のある付箋の、子の側に出す、枝をたたむ・広げるボタン。たたむのは押した人の画面だけ。
export function BoardBranchToggles({
  notes,
  branches,
  collapsed,
  onToggle,
  animate = false,
  colorful = false,
  left,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  /** 根の左へ伸ばした枝の子。左へ伸びる付箋のボタンは左の結び目に載せる。 */
  left?: ReadonlySet<string>;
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
  // 指している間にボタンが消える（ほかの人が子を消した）と、離れた知らせが来ない。印を残さない。
  const heldRef = useRef<string | null>(null);
  const hold = (noteId: string | null) => {
    if (heldRef.current !== null) holdGrowHandle(heldRef.current, false);
    if (noteId !== null) holdGrowHandle(noteId, true);
    heldRef.current = noteId;
  };
  const heldGone = !toggles.some((note) => note.id === heldRef.current);
  useEffect(() => {
    if (!heldGone || heldRef.current === null) return;
    holdGrowHandle(heldRef.current, false);
    heldRef.current = null;
  });
  if (toggles.length === 0) return null;
  const colors = colorful ? branchColors(branches) : null;
  const toggleSide = toggleSidesOf(branches, left);
  return (
    <>
      {toggles.map((note) => {
        const isCollapsed = collapsed.has(note.id);
        const count = isCollapsed ? descendantsOf(branches, note.id).length : 0;
        const label = isCollapsed ? t("expand", { count }) : t("collapse");
        const side = toggleSide(note.id);
        const edge = edgeOf(note, side);
        const color = parentColor(colors, branches, note.id);
        return (
          <Hint key={note.id} label={label}>
            <button
              type="button"
              data-board-native-control
              data-board-export="skip"
              className={styles.toggle}
              data-collapsed={isCollapsed}
              data-animate={animate}
              data-branch-color={color}
              aria-label={label}
              aria-expanded={!isCollapsed}
              style={{
                left: edge.x + step(side) * BRANCH_KNOT,
                top: edge.y,
                zIndex: BRANCH_TOGGLE_Z_INDEX,
                ...lineColorStyle(color),
                ...(animate ? MIND_MAP_MOTION_STYLE : {}),
              }}
              onPointerEnter={() => hold(note.id)}
              onPointerLeave={() => hold(null)}
              onClick={() => onToggle(note.id)}
            >
              {isCollapsed ? (
                <span aria-hidden="true">{count}</span>
              ) : (
                <span aria-hidden="true" className={styles.minus} />
              )}
            </button>
          </Hint>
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
  side = "right",
}: {
  /** ＋を出す側。根の左へ伸ばす＋と、左へ伸びた枝の付箋の＋は左に出す。 */
  side?: Side;
  /** この側に子がある（線の結び目の外に置く）。 */
  hasChildren: boolean;
  visible: boolean;
  onGrow: () => void;
  /** ＋を押し始めた。そのまま引くと、離した先の付箋を子としてつなぐ（盤面が受け持つ）。 */
  onLinkPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const t = useTranslations("app.freeBoard.branch");
  const label = t(side === "left" ? "growLeft" : "grow");
  return (
    <Hint label={label}>
      <button
        type="button"
        tabIndex={-1}
        data-board-native-control
        data-board-export="skip"
        data-visible={visible}
        data-beside-toggle={hasChildren}
        data-side={side}
        // 指したときだけ見える＋は読み上げに出さない（キーボードは付箋の Tab で足す）。
        aria-hidden={!visible}
        className={styles.grow}
        aria-label={label}
        onPointerDown={(event) => {
          event.stopPropagation();
          onLinkPointerDown?.(event);
        }}
        onClick={onGrow}
      >
        <Plus aria-hidden="true" />
      </button>
    </Hint>
  );
}
