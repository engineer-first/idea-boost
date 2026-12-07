"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import {
  isFlickDown,
  mapPointToScreen,
  moveGhost,
  nextCardId,
  type PointerSample,
  quadrantOf,
  type ScreenPoint,
  type ScreenRect,
} from "../logic/idea-map-card-deck";
import { useGestureHint } from "../logic/use-gesture-hint";

export type IdeaMapCardDeckNote = {
  id: string;
  color: NoteColor;
  content: string;
  /** 今の置き場所（0〜100）。 */
  feasibility: number;
  value: number;
};

export type IdeaMapCardDeckProps = {
  notes: readonly IdeaMapCardDeckNote[];
  /** 2 軸マップの付箋を置く面が、画面のどこに見えているか。見えていなければ null。 */
  getPlaneRect: () => ScreenRect | null;
  /** 画面上の点へ付箋を置く。置けたら true。 */
  onPlace: (noteId: string, clientX: number, clientY: number) => boolean;
  disabled?: boolean;
  /** カードの下に並べるほかの操作（「個人に戻って書き足す」など）。 */
  footer?: ReactNode;
  /** 開始待ちで決めた2軸の設定。渡さなければ価値×実現のしやすさ。 */
  settings?: IdeaMapSettings;
};

// 指を動かしたとみなす距離（px）。これ未満で離したときは置かない。
const DRAG_START_DISTANCE = 8;
// 矢印キー 1 回で動かす割合（各軸の 10 分の 1）。
const KEY_STEP_RATIO = 0.1;

type Drag = {
  pointerId: number;
  /** 押し始めたときのカードの付箋。離すまでに今のカードが替わったら置かない。 */
  noteId: string;
  startX: number;
  startY: number;
  ghostStart: ScreenPoint;
  samples: PointerSample[];
  moved: boolean;
};

// スマホ縦の 3-3（価値×実現のしやすさで評価）で、付箋を 1 枚ずつ大きなカードで読み、
// 指で動かして 2 軸マップへ置く（案 B）。動かしている間は盤面に影を出し、指と同じだけ動かす。
// 下へ素早くはらうと「あとで」にして次のカードへ進む。付箋に名前は出さない。
export function IdeaMapCardDeck({
  notes,
  getPlaneRect,
  onPlace,
  disabled = false,
  footer,
  settings = DEFAULT_IDEA_MAP_SETTINGS,
}: IdeaMapCardDeckProps) {
  const t = useTranslations("app.mapCardDeck");
  const axes = resolveIdeaMapAxisLabels(
    settings,
    useLocale() === "en" ? "en" : "ja",
  );
  const canvas = useTranslations("app.boardCanvas");
  const instructionsId = useId();
  const ids = notes.map((note) => note.id);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const current =
    notes.find((note) => note.id === currentId) ?? notes[0] ?? null;
  const [ghost, setGhost] = useState<ScreenPoint | null>(null);
  const [offset, setOffset] = useState({ dx: 0, dy: 0 });
  const dragRef = useRef<Drag | null>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const quadrantRef = useRef<string | null>(null);
  const hint = useGestureHint("map-card");

  const empty = current === null;
  // 動かしている間にカードが無くなると指を離す合図が届かないので、残った動きを捨てる。
  // 捨てないと、カードがまた出てきても動かせない。
  useEffect(() => {
    if (!empty) return;
    dragRef.current = null;
    setGhost(null);
    setOffset({ dx: 0, dy: 0 });
  }, [empty]);

  if (current === null) return null;
  const position = ids.indexOf(current.id) + 1;
  const style = NOTE_COLOR_STYLES[current.color];

  const startPoint = (): { plane: ScreenRect; point: ScreenPoint } | null => {
    const plane = getPlaneRect();
    if (!plane) return null;
    return {
      plane,
      point: mapPointToScreen(
        { feasibility: current.feasibility, value: current.value },
        plane,
      ),
    };
  };

  const advance = () => {
    setCurrentId(nextCardId(ids, current.id));
    setGhost(null);
    setOffset({ dx: 0, dy: 0 });
    quadrantRef.current = null;
  };

  // 象限をまたいだら、カードを小さく揺らして知らせる（iPhone の Safari は Web から振動できないため）。
  const nudgeOnQuadrantChange = (point: ScreenPoint, plane: ScreenRect) => {
    const quadrant = quadrantOf(point, plane);
    if (quadrantRef.current !== null && quadrantRef.current !== quadrant) {
      const reduce =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduce)
        cardRef.current?.animate?.(
          [
            { translate: "0 0" },
            { translate: "-3px 0" },
            { translate: "3px 0" },
            { translate: "0 0" },
          ],
          { duration: 180, composite: "add" },
        );
    }
    quadrantRef.current = quadrant;
  };

  const resetDrag = () => {
    setGhost(null);
    setOffset({ dx: 0, dy: 0 });
  };

  const place = (point: ScreenPoint) => {
    const placed = onPlace(current.id, point.x, point.y);
    hint.dismiss();
    if (placed) advance();
    else resetDrag();
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0 || dragRef.current) return;
    // カードに触れたら、重ねていた初めての案内は閉じる（案内に閉じるボタンは置かない）。
    hint.dismiss();
    const start = startPoint();
    if (!start) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      noteId: current.id,
      startX: event.clientX,
      startY: event.clientY,
      ghostStart: start.point,
      samples: [{ y: event.clientY, time: performance.now() }],
      moved: false,
    };
    quadrantRef.current = quadrantOf(start.point, start.plane);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    drag.samples.push({ y: event.clientY, time: performance.now() });
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_START_DISTANCE) return;
    drag.moved = true;
    const plane = getPlaneRect();
    if (!plane) return;
    const next = moveGhost(drag.ghostStart, { dx, dy }, plane);
    nudgeOnQuadrantChange(next, plane);
    setGhost(next);
    // カードは指に少しだけついてくる。置き場所は盤面の影で見る。
    setOffset({ dx: dx * 0.25, dy: dy * 0.25 });
  };

  const finishDrag = (
    event: PointerEvent<HTMLButtonElement>,
    cancel: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (cancel || !drag.moved || drag.noteId !== current.id) {
      resetDrag();
      return;
    }
    drag.samples.push({ y: event.clientY, time: performance.now() });
    if (isFlickDown(drag.samples, drag.startY)) {
      hint.dismiss();
      advance();
      return;
    }
    const plane = getPlaneRect();
    if (!plane) {
      resetDrag();
      return;
    }
    place(
      moveGhost(
        drag.ghostStart,
        { dx: event.clientX - drag.startX, dy: event.clientY - drag.startY },
        plane,
      ),
    );
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "Enter" || event.key === " ") {
      const start = startPoint();
      if (!start) return;
      event.preventDefault();
      place(ghost ?? start.point);
      return;
    }
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = steps[event.key];
    if (!step) return;
    const start = startPoint();
    if (!start) return;
    event.preventDefault();
    const { plane } = start;
    const next = moveGhost(
      ghost ?? start.point,
      {
        dx: step[0] * (plane.right - plane.left) * KEY_STEP_RATIO,
        dy: step[1] * (plane.bottom - plane.top) * KEY_STEP_RATIO,
      },
      plane,
    );
    setGhost(next);
  };

  return (
    <section
      aria-label={t("label")}
      className="pointer-events-auto w-full max-w-[26rem] rounded-2xl bg-background px-3 py-2 shadow-tool"
      data-testid="idea-map-card-deck"
    >
      <div className="relative">
        {/* 初めての案内はカードに重ねて出し、操作の箱の高さを変えない（盤面の全体表示がずれないように）。
            重ねても指の動きはカードへ通す。 */}
        {hint.visible ? (
          <div
            role="note"
            className="pointer-events-none absolute inset-y-0 left-1/2 z-10 flex [@media(max-height:560px)]:hidden w-[min(18rem,100%)] -translate-x-1/2 flex-col justify-center gap-1 rounded-note bg-muted/95 px-3 py-2 text-sm"
          >
            <p>{t("hint")}</p>
          </div>
        ) : null}
        <button
          ref={cardRef}
          type="button"
          aria-roledescription={t("roleDescription")}
          aria-label={t("card", {
            content: current.content || canvas("noContent"),
          })}
          aria-describedby={instructionsId}
          aria-disabled={disabled || undefined}
          data-testid="idea-map-card"
          className="mx-auto block h-24 overflow-hidden [@media(max-height:560px)]:h-10 [@media(max-height:560px)]:py-2 [@media(max-height:560px)]:text-sm text-left w-[min(18rem,100%)] cursor-grab touch-none rounded-note px-4 py-3 text-base leading-snug break-words shadow-tool outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          style={{
            backgroundColor: style.backgroundColor,
            color: style.foregroundColor,
            transform: `translate(${offset.dx}px, ${offset.dy}px) rotate(${offset.dx * 0.05}deg)`,
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (!dragRef.current) resetDrag();
          }}
        >
          <span className="line-clamp-3 [@media(max-height:560px)]:line-clamp-1">
            {current.content || canvas("noContent")}
          </span>
        </button>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <p className="text-sm font-bold tabular-nums">
          {t("count", { current: position, total: ids.length })}
        </p>
        <p id={instructionsId}>
          <span aria-hidden="true">
            {axes.custom
              ? t("axesCustom", { y: axes.y, x: axes.x })
              : t("axes")}
          </span>
          <span className="sr-only">{t("keyboard")}</span>
        </p>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant="secondary"
          className="h-11 px-4"
          disabled={disabled || ids.length < 2}
          onClick={advance}
        >
          {t("later")}
        </Button>
        {footer}
      </div>
      {ghost ? (
        <div
          aria-hidden="true"
          data-testid="idea-map-card-ghost"
          className="pointer-events-none fixed z-50 h-9 w-12 -translate-x-1/2 -translate-y-1/2 rounded-note opacity-80 outline-2 outline-offset-2 outline-state-select outline-dashed"
          style={{
            left: `${ghost.x}px`,
            top: `${ghost.y}px`,
            backgroundColor: style.backgroundColor,
          }}
        />
      ) : null}
    </section>
  );
}
