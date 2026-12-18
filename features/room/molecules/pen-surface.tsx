"use client";

import {
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import type { BoardShape } from "@/contracts/board-shape";
import {
  BOARD_STROKE_MAX_POINTS,
  type BoardStroke,
  type BoardStrokeColor,
  type BoardStrokeKind,
  type BoardStrokeWidth,
  simplifyStrokePoints,
} from "@/contracts/board-stroke";
import {
  findShapeAt,
  findShapesAlongSegment,
} from "../logic/board-shape-geometry";
import { findStrokeAt, findStrokesAlongSegment } from "../logic/board-strokes";
import type { CanvasCamera } from "../logic/canvas-camera";
import { BoardStrokePath } from "./board-strokes";

// 消しゴムの当たりの幅（画面の px）。拡大率で割って盤面の座標にし、拡大しても手ざわりを変えない。
// 指は先が見えず太いので広くする。マウスでは、この幅の丸をカーソルにして当たる大きさを見せる。
const ERASER_REACH_PX = 10;
const ERASER_TOUCH_REACH_PX = 16;
// 消す予定の線の濃さ。まだ板にあることが分かり、消える線だと見分けられる薄さ。
// 線の濃さを置き換える。蛍光ペンはもとが薄い（0.4）ので、ペンと同じ 0.2 では違いが見えにくい。
// もとの 3 割ほどに下げる（0.4 に 0.2 を掛けた 0.08 では、黄が地に溶けて見えなくなる）。
const ERASE_MARK_OPACITY = 0.2;
const ERASE_MARK_HIGHLIGHTER_OPACITY = 0.12;
// 消しゴムの尾が消えるまでの長さ。
const ERASER_TRAIL_MS = 200;
// 描き終えた線が板に届くのを待つ長さ。届かなければ手元の線を外す。
const COMMIT_WAIT_MS = 4000;

type CommittedLine = {
  id: string;
  points: number[];
  kind: BoardStrokeKind;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  // 送った時刻。届かないまま COMMIT_WAIT_MS 過ぎたら外す。
  sentAt: number;
};

export type PenSurfaceProps = {
  // つながっていない間は描けない（送れずに線が消えるため）。
  disabled?: boolean;
  camera: CanvasCamera;
  erasing: boolean;
  kind: BoardStrokeKind;
  color: BoardStrokeColor;
  width: BoardStrokeWidth;
  strokes: readonly BoardStroke[];
  // 板の図形・線・矢印・文字。消しゴムは線と同じく、なぞると薄くなり、離すと消える。
  shapes?: readonly BoardShape[];
  // 描き終えた線（盤面の座標）。送った線の id を返し、送れなかったら null。
  onCommit: (points: number[]) => string | null;
  // 消しゴムの 1 なぞり（離したとき）で消す線と物。1 回の取り消しで全部戻る単位。
  onErase: (strokeIds: string[], shapeIds: string[]) => void;
};

type Point = { x: number; y: number };

// 消しゴムの 1 なぞり。印（消す予定）は自分の画面だけに持ち、板には離したときだけ送る。
type EraserSession = {
  pointerId: number;
  last: Point;
  reach: number;
  moved: boolean;
};

// ペンを選んでいる間だけ盤面に重ね、描く・消す操作を受ける。付箋の選択や盤面の移動には渡さない。
// 描いている途中の線は画面の座標で手元に描き、描き終えたら盤面の座標にして送る。
// 送った線は板に届くまで手元に描き続け、離した瞬間に線が消えて出直す（ちらつく）のを防ぐ。
// 消しゴムは、なぞった線をその場で薄くし（消す予定の印）、離したときにまとめて消す。
// Esc・Alt を押しながらなぞり直す・2 本目の指・途中で切れたなぞりでは、印を外して何も消さない。
const NO_SHAPES: readonly BoardShape[] = [];

export function PenSurface({
  disabled = false,
  camera,
  erasing,
  kind,
  color,
  width,
  strokes,
  shapes = NO_SHAPES,
  onCommit,
  onErase,
}: PenSurfaceProps) {
  const [draft, setDraft] = useState<number[] | null>(null);
  const drawing = useRef<{ pointerId: number; points: number[] } | null>(null);
  const eraser = useRef<EraserSession | null>(null);
  const [marks, setMarkState] = useState<ReadonlySet<string>>(new Set());
  // 離したときに、まだ描き直していない最後の印まで送れるよう、印は手元にも持つ。
  const marksRef = useRef<ReadonlySet<string>>(marks);
  function setMarks(next: ReadonlySet<string>): void {
    if (next === marksRef.current) return;
    marksRef.current = next;
    setMarkState(next);
  }
  // 離して送った線。板から消えるまで見せず、届かなければ少し待って戻す。
  const [sentErase, setErasingSent] = useState<{
    ids: ReadonlySet<string>;
    sentAt: number;
  } | null>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const trailFrame = useRef<number | null>(null);
  const strokeIds = new Set(strokes.map((stroke) => stroke.id));
  const shapeIds = new Set(shapes.map((shape) => shape.id));
  const present = new Set([...strokeIds, ...shapeIds]);
  // ほかの人が先に消した線は、印から静かに外す。
  const markedIds = [...marks].filter((id) => present.has(id));
  const erasedIds = sentErase
    ? [...sentErase.ids].filter((id) => present.has(id))
    : [];
  if (sentErase && erasedIds.length === 0) setErasingSent(null);
  const markedStrokes = markedIds.filter((id) => strokeIds.has(id));
  const markedShapes = markedIds.filter((id) => shapeIds.has(id));
  const erasedStrokes = erasedIds.filter((id) => strokeIds.has(id));
  const erasedShapes = erasedIds.filter((id) => shapeIds.has(id));
  const [committed, setCommitted] = useState<readonly CommittedLine[]>([]);
  const arrived = committed.filter((line) =>
    strokes.some((stroke) => stroke.id === line.id),
  );
  if (arrived.length > 0)
    setCommitted((current) =>
      current.filter((line) => !arrived.includes(line)),
    );

  // 届かない線（断られた・消された）は、送ってから待ちすぎずに外す。線ごとに送った時刻で数え、
  // あとから描いた線で数え直さない。
  useEffect(() => {
    if (committed.length === 0) return;
    const oldest = Math.min(...committed.map((line) => line.sentAt));
    const timer = setTimeout(
      () => {
        const now = Date.now();
        setCommitted((current) =>
          current.filter((line) => now - line.sentAt < COMMIT_WAIT_MS),
        );
      },
      Math.max(0, oldest + COMMIT_WAIT_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [committed]);

  useEffect(() => {
    if (!sentErase) return;
    const timer = setTimeout(
      () => setErasingSent(null),
      Math.max(0, sentErase.sentAt + COMMIT_WAIT_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [sentErase]);

  // なぞっている途中の Esc は、なぞりをやめる（板のほかの Esc には渡さない）。
  const cancelOnEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || !eraser.current) return;
    event.preventDefault();
    event.stopPropagation();
    cancelErasing();
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => cancelOnEscape(event);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // 2 本目の指は、盤面が拡大・移動に回すため捕捉の段で止め、この面まで届かないことがある。
  // 窓で先に見て、描きかけの線・なぞりかけの消しゴムを捨てる（盤面への受け渡しは止めない）。
  // 触れている指。ほかの指が触れている間は、描く・消すを始めない。
  const pointersDown = useRef(new Set<number>());
  // 今の線・なぞりを指で始めたか。
  const activeByTouch = useRef(false);
  const dropOnSecondPointer = useEffectEvent(
    (event: globalThis.PointerEvent) => {
      if (event.pointerType === "touch") {
        // 最初の指（isPrimary）が触れたときは、ほかに触れている指は無い。離す合図を
        // 取りこぼした指が残り、ずっと描けなくなるのを防ぐ。
        if (event.isPrimary) pointersDown.current.clear();
        pointersDown.current.add(event.pointerId);
      }
      // 指で描いて・なぞっている間の、別の指だけを見る（ペン先と手のひら、ボタンを押す指は外す）。
      const active = drawing.current ?? eraser.current;
      if (
        !active ||
        !activeByTouch.current ||
        event.pointerType !== "touch" ||
        active.pointerId === event.pointerId
      )
        return;
      drawing.current = null;
      setDraft(null);
      cancelErasing();
    },
  );
  useEffect(() => {
    const onDown = (event: globalThis.PointerEvent) =>
      dropOnSecondPointer(event);
    const onUp = (event: globalThis.PointerEvent) =>
      pointersDown.current.delete(event.pointerId);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  useEffect(
    () => () => {
      if (trailFrame.current !== null) cancelAnimationFrame(trailFrame.current);
    },
    [],
  );

  function toWorld(
    event: PointerEvent<HTMLDivElement>,
    at: { clientX: number; clientY: number } = event,
  ): {
    x: number;
    y: number;
  } {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (at.clientX - rect.left - camera.x) / camera.zoom,
      y: (at.clientY - rect.top - camera.y) / camera.zoom,
    };
  }

  function cancelErasing(): void {
    eraser.current = null;
    if (marksRef.current.size > 0) setMarks(new Set());
  }

  // 前の位置から今の位置までの区間に当たった線に印を付ける。Alt を押していれば印を外す。
  function eraseAlong(
    event: PointerEvent<HTMLDivElement>,
    session: EraserSession,
    to: Point,
  ): void {
    const hits: { id: string }[] = [
      ...findStrokesAlongSegment(strokes, session.last, to, session.reach),
      ...findShapesAlongSegment(shapes, session.last, to, session.reach),
    ];
    session.last = to;
    if (hits.length === 0) return;
    const current = marksRef.current;
    const changed = hits.some((hit) => current.has(hit.id) === !!event.altKey);
    if (!changed) return;
    const next = new Set(current);
    for (const hit of hits) {
      if (event.altKey) next.delete(hit.id);
      else next.add(hit.id);
    }
    setMarks(next);
  }

  function finishErasing(): void {
    const session = eraser.current;
    eraser.current = null;
    if (!session) return;
    const ids = [...marksRef.current].filter((id) => present.has(id));
    setMarks(new Set());
    if (ids.length === 0 || disabled) return;
    // 前に送ってまだ板から消えていない線も、続けて隠しておく。
    setErasingSent((current) => ({
      ids: new Set([...(current?.ids ?? []), ...ids]),
      sentAt: Date.now(),
    }));
    onErase(
      ids.filter((id) => strokeIds.has(id)),
      ids.filter((id) => shapeIds.has(id)),
    );
  }

  // 消しゴムの丸を、指している所へ動かす（描き直さずに位置だけ変える）。
  function moveCursor(event: PointerEvent<HTMLDivElement>): void {
    const cursor = cursorRef.current;
    if (!cursor) return;
    const visible = event.pointerType !== "touch";
    cursor.style.display = visible ? "block" : "none";
    if (!visible) return;
    const rect = event.currentTarget.getBoundingClientRect();
    cursor.style.transform = `translate(${event.clientX - rect.left}px, ${event.clientY - rect.top}px)`;
  }

  // 消しゴムの尾。動かした跡を短く残し、すぐ消す。動きを控える設定では描かない。
  function pushTrail(event: PointerEvent<HTMLDivElement>): void {
    if (
      typeof window === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const rect = event.currentTarget.getBoundingClientRect();
    trail.current.push({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      t: performance.now(),
    });
    if (trailFrame.current === null)
      trailFrame.current = requestAnimationFrame(drawTrail);
  }

  function drawTrail(now: number): void {
    trail.current = trail.current.filter(
      (point) => now - point.t < ERASER_TRAIL_MS,
    );
    const path = trailRef.current;
    if (path)
      path.setAttribute(
        "d",
        trail.current.length > 1
          ? `M${trail.current.map((point) => `${point.x} ${point.y}`).join("L")}`
          : "",
      );
    trailFrame.current =
      trail.current.length > 0 ? requestAnimationFrame(drawTrail) : null;
  }

  function finish(): void {
    const current = drawing.current;
    drawing.current = null;
    setDraft(null);
    if (!current || current.points.length < 4) return;
    const points = fitStrokePoints(current.points, 1 / camera.zoom);
    const id = onCommit(points);
    if (id !== null)
      setCommitted((lines) => [
        ...lines,
        { id, points, kind, color, width, sentAt: Date.now() },
      ]);
  }

  return (
    <div
      data-testid="pen-surface"
      className={`absolute inset-0 z-10 touch-none ${disabled ? "cursor-not-allowed" : erasing ? "cursor-none" : "cursor-crosshair"}`}
      onPointerDown={(event) => {
        if (event.button !== 0 || disabled) return;
        event.stopPropagation();
        // 2 本目の指が触れたら、描きかけの線・なぞりかけの消しゴムを捨てて拡大・移動に任せる。
        // 捨てた後も、ほかの指が触れている間は新しく始めない。
        const active = drawing.current ?? eraser.current;
        if (
          (active && active.pointerId !== event.pointerId) ||
          (event.pointerType === "touch" &&
            [...pointersDown.current].some((id) => id !== event.pointerId))
        ) {
          drawing.current = null;
          setDraft(null);
          cancelErasing();
          return;
        }
        activeByTouch.current = event.pointerType === "touch";
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // 実際のポインターがない環境（テスト）では捕まえなくてよい。
        }
        if (erasing) {
          const point = toWorld(event);
          const reach =
            (event.pointerType === "touch"
              ? ERASER_TOUCH_REACH_PX
              : ERASER_REACH_PX) / camera.zoom;
          eraser.current = {
            pointerId: event.pointerId,
            last: point,
            reach,
            moved: false,
          };
          // 押しただけなら、その下のいちばん上の線 1 本（無ければいちばん前の物）に印を付ける。
          const hit = event.altKey
            ? null
            : (findStrokeAt(strokes, point, reach) ??
              findShapeAt(shapes, point, reach));
          setMarks(hit ? new Set([hit.id]) : new Set());
          moveCursor(event);
          pushTrail(event);
          return;
        }
        const point = toWorld(event);
        drawing.current = {
          pointerId: event.pointerId,
          points: [point.x, point.y],
        };
        setDraft([point.x, point.y]);
      }}
      onPointerMove={(event) => {
        if (erasing) moveCursor(event);
        const session = eraser.current;
        if (erasing && session && session.pointerId === event.pointerId) {
          session.moved = true;
          // 速く動かしたときにまとめて届く途中の位置も、順に区間でつなぐ。
          const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
          for (const sample of samples.length > 0 ? samples : [event])
            eraseAlong(event, session, toWorld(event, sample));
          pushTrail(event);
          return;
        }
        const current = drawing.current;
        if (!current || current.pointerId !== event.pointerId) return;
        // 速く動かすと、ブラウザは画面の書き換えまでの途中の位置を 1 回にまとめて届ける。
        // 途中の位置も線に入れ、点の間が開いて丸が角張るのを防ぐ。
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length > 0 ? samples : [event]) {
          const point = toWorld(event, sample);
          current.points.push(point.x, point.y);
        }
        setDraft([...current.points]);
      }}
      onPointerLeave={() => {
        if (cursorRef.current) cursorRef.current.style.display = "none";
      }}
      onPointerUp={(event) => {
        if (eraser.current?.pointerId === event.pointerId) {
          finishErasing();
          return;
        }
        if (eraser.current) return;
        finish();
      }}
      onPointerCancel={() => {
        drawing.current = null;
        setDraft(null);
        cancelErasing();
      }}
    >
      {markedIds.length > 0 ? (
        // 消す予定の線と物は、板の上でその場に薄くする（自分の画面だけ。板には送らない）。
        <style data-testid="eraser-marks">
          {markedStrokes.length > 0
            ? strokeRule(markedStrokes, `stroke-opacity:${ERASE_MARK_OPACITY}`)
            : null}
          {markedStrokes.length > 0
            ? strokeRule(
                markedStrokes,
                `stroke-opacity:${ERASE_MARK_HIGHLIGHTER_OPACITY}`,
                '[data-stroke-kind="highlighter"]',
              )
            : null}
          {markedShapes.length > 0
            ? shapeRule(markedShapes, `opacity:${ERASE_MARK_OPACITY}`)
            : null}
        </style>
      ) : null}
      {erasedIds.length > 0 ? (
        <style data-testid="eraser-erased">
          {erasedStrokes.length > 0
            ? strokeRule(erasedStrokes, "visibility:hidden")
            : null}
          {erasedShapes.length > 0
            ? shapeRule(erasedShapes, "visibility:hidden")
            : null}
        </style>
      ) : null}
      {erasing && !disabled ? (
        <>
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <path
              ref={trailRef}
              fill="none"
              className="stroke-muted-foreground"
              strokeOpacity={0.35}
              strokeWidth={ERASER_REACH_PX * 2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div
            ref={cursorRef}
            aria-hidden="true"
            data-testid="eraser-cursor"
            className="pointer-events-none absolute top-0 left-0 hidden rounded-full border-[1.5px] border-muted-foreground bg-background/60"
            style={{
              width: ERASER_REACH_PX * 2,
              height: ERASER_REACH_PX * 2,
              margin: -ERASER_REACH_PX,
            }}
          />
        </>
      ) : null}
      {committed.length > 0 || (draft && draft.length >= 4) ? (
        <svg
          aria-hidden="true"
          data-testid="pen-draft"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <g
            transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}
          >
            {committed.map((line) => (
              <BoardStrokePath key={line.id} stroke={line} />
            ))}
            {draft && draft.length >= 4 ? (
              <BoardStrokePath stroke={{ points: draft, kind, color, width }} />
            ) : null}
          </g>
        </svg>
      ) : null}
    </div>
  );
}

// 板の線（data-stroke-id）の見た目を変える規則。id は板が決めた形（guid）なので、そのまま書ける。
function strokeRule(
  ids: readonly string[],
  declaration: string,
  narrow = "",
): string {
  return `${ids.map((id) => `[data-stroke-id="${id}"]${narrow}`).join(",")}{${declaration}}`;
}

// 板の物（data-shape-id）の見た目を変える規則。印は物の透明度を置き換える（薄い物ほど消える物と分かるように）。
function shapeRule(ids: readonly string[], declaration: string): string {
  return `${ids.map((id) => `[data-shape-id="${id}"]`).join(",")}{${declaration}}`;
}

// 画面で 1px より近い点を捨て、それでも板が受ける点の数を超える長い線は、間を広げて収める。
function fitStrokePoints(points: readonly number[], reach: number): number[] {
  let fitted = simplifyStrokePoints(points, reach);
  for (
    let wider = reach * 1.5;
    fitted.length / 2 > BOARD_STROKE_MAX_POINTS;
    wider *= 1.5
  )
    fitted = simplifyStrokePoints(points, wider);
  return fitted;
}
