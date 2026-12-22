import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { type FlowDragEdge, flowDragEdgeOf } from "./flow-drag-edge";

// 流れの一覧で、行や部品を指（マウス・ペン）で持って動かす。
// 入れられる所（targets）は呼び出し側が純粋なロジック（flow-step-order）で決め、
// ここは「どの線の近くにいるか」と「部品の一覧の上にいるか」だけを見る。
// 4px 動くまでは持たないので、押すだけ（クリック）は今までどおりボタンとして働く。

const START_DISTANCE = 4;
// 挿入線からこの距離までなら、そこへ入れる。
const SNAP_DISTANCE = 48;
// 端で止まってから送り始めるまでの間。端を通り過ぎるだけのときや、動きが一瞬途切れたときは送らない。
const EDGE_DELAY_MS = 200;
// 待つ間にこれより動いたら、まだ運んでいる途中と見なして待ち直す。端を越えて帯へまっすぐ運ぶときは送らない。
const EDGE_STILL_DISTANCE = 8;
// 端で送る一番速い速さ（1 秒あたりの px）。
const EDGE_SPEED = 900;
// これだけ送ったら、並べ替えのために送っていると見なし、帯の上でも外さない。
const CARRIED_DISTANCE = 24;

export type FlowDragItem<Source> = {
  source: Source;
  // 入れられる所。行の間の要素の data-flow-gap の値。
  targets: readonly string[];
  // 部品の一覧へ戻すと外れるか。
  removable: boolean;
};

export type FlowDragState<Source> = {
  source: Source;
  // 持ち上げた要素の、指からのずれと幅。
  offsetX: number;
  offsetY: number;
  width: number;
  x: number;
  y: number;
  // いま離すと入る所。"remove" は部品の一覧の上（外す）。
  over: string | "remove" | null;
  // 枠の端で送っているか。この間は、帯の上で離しても外さない。
  edge: boolean;
};

export type UseFlowStepDragOptions<Source> = {
  // 行の間の要素（data-flow-gap）と部品の一覧を探す範囲。
  containerRef: RefObject<HTMLElement | null>;
  partsRef: RefObject<HTMLElement | null>;
  // 部品の一覧が流れの上に重なっているか。重なっていれば、その上は流れの中と数えない。
  partsOverlap?: boolean;
  // 持ったまま枠の端へ運んだら、枠を送るか。
  edgeScroll?: boolean;
  disabled: boolean;
  onDropAt: (source: Source, gap: string) => void;
  onDropRemove: (source: Source) => void;
};

export type UseFlowStepDragResult<Source> = {
  // 持っている間の様子。持っていなければ null。
  drag: FlowDragState<Source> | null;
  // 行や部品の pointerdown から呼ぶ。4px 動いたら持ち始める。
  start: (
    event: ReactPointerEvent<HTMLElement>,
    item: FlowDragItem<Source>,
  ) => void;
  // 持って離した直後のクリックなら true。
  consumeDragClick: () => boolean;
};

// 一覧を送っている、いちばん内側の枠。
function scrollerOf(element: HTMLElement | null): HTMLElement | null {
  for (let node = element?.parentElement; node; node = node.parentElement)
    if (
      /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight
    )
      return node;
  return null;
}

export function useFlowStepDrag<Source>({
  containerRef,
  partsRef,
  partsOverlap = false,
  edgeScroll = false,
  disabled,
  onDropAt,
  onDropRemove,
}: UseFlowStepDragOptions<Source>): UseFlowStepDragResult<Source> {
  const [drag, setDrag] = useState<FlowDragState<Source> | null>(null);
  // 持って離した直後のクリックを、ボタンを押したことにしない。
  const suppressClick = useRef(false);
  const latest = useRef({ onDropAt, onDropRemove });
  latest.current = { onDropAt, onDropRemove };
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);
  useEffect(() => {
    if (disabled) cleanup.current?.();
  }, [disabled]);

  const findOver = useCallback(
    (
      item: FlowDragItem<Source>,
      x: number,
      pointerY: number,
      edge: boolean,
    ): FlowDragState<Source>["over"] => {
      const parts = partsRef.current?.getBoundingClientRect();
      // 端で送っている間は、帯のすぐ上の行の間へ入れる。
      const y = edge && parts ? Math.min(pointerY, parts.top - 1) : pointerY;
      if (
        parts &&
        x >= parts.left &&
        x <= parts.right &&
        y >= parts.top &&
        y <= parts.bottom
      ) {
        if (item.removable) return "remove";
        if (partsOverlap) return null;
      }
      const container = containerRef.current;
      if (!container) return null;
      const box = container.getBoundingClientRect();
      if (x < box.left - SNAP_DISTANCE || x > box.right + SNAP_DISTANCE)
        return null;
      let best: { gap: string; distance: number } | null = null;
      for (const gap of item.targets) {
        const element = container.querySelector<HTMLElement>(
          `[data-flow-gap="${gap}"]`,
        );
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        const middle = rect.top + rect.height / 2;
        // 部品の一覧に隠れて挿入線が見えない所へは入れない。
        if (partsOverlap && parts && middle >= parts.top) continue;
        const distance = Math.abs(y - middle);
        if (distance <= SNAP_DISTANCE && (!best || distance < best.distance))
          best = { gap, distance };
      }
      return best?.gap ?? null;
    },
    [containerRef, partsRef, partsOverlap],
  );

  const start = useCallback(
    (event: ReactPointerEvent<HTMLElement>, item: FlowDragItem<Source>) => {
      // 指では一覧のスクロールとぶつかるので持たない（＋と×・部品を押して足し外しする）。
      if (
        disabled ||
        event.button !== 0 ||
        !event.isPrimary ||
        event.pointerType === "touch"
      )
        return;
      cleanup.current?.();
      const origin = event.currentTarget;
      // 持ち上げる見た目は、つまみなら行全体、部品ならそのボタン。
      const lifted =
        origin.closest<HTMLElement>("[data-flow-draggable]") ?? origin;
      const startX = event.clientX;
      const startY = event.clientY;
      let active = false;
      let over: FlowDragState<Source>["over"] = null;
      let pointer = { x: startX, y: startY };
      const scroller = edgeScroll ? scrollerOf(containerRef.current) : null;
      // 部品は帯から持ち上げるので、一度帯と端を離れるまでは送らない。
      let edgeReady = item.removable || !partsRef.current?.contains(origin);
      let edge = false;
      let edgeSince = 0;
      let edgeY = 0;
      let scrolling = false;
      let lastFrame = 0;
      let carried = 0;
      let frame = 0;
      // 枠が送られている間、最後に送ったときの指の位置。部品のほうから指の下へ来ただけでは外さない。
      let parked: { x: number; y: number } | null = null;
      let advancing = false;

      // 部品の帯が枠の下に留まっているか。上に留める幅（一覧の横に置く形の指定）は数えない。
      const partsFloat = () => {
        if (!partsRef.current) return false;
        const { position, bottom } = getComputedStyle(partsRef.current);
        return position === "sticky" && bottom !== "auto";
      };
      // 枠の端にいるかを見て、今離すと入る所を決め直す。
      const locate = (): FlowDragEdge => {
        const found = edgeOf();
        const { rate } = found;
        if (rate === 0) {
          edgeSince = 0;
          scrolling = false;
        }
        const band = partsRef.current?.getBoundingClientRect();
        // 送った後は、終わりまで送り切っても帯では外さない。流れの中まで戻ったら、また外せる。
        if (rate === 0 && band && pointer.y < band.top - SNAP_DISTANCE)
          carried = 0;
        if (
          parked &&
          !advancing &&
          Math.hypot(pointer.x - parked.x, pointer.y - parked.y) >
            EDGE_STILL_DISTANCE
        )
          parked = null;
        // 帯が留まらない幅では、部品は流れの下にある。送り終えてから指を動かせば、その上で外せる。
        edge = partsFloat()
          ? rate !== 0 || carried >= CARRIED_DISTANCE
          : parked !== null;
        over = findOver(item, pointer.x, pointer.y, edge);
        return found;
      };
      const edgeOf = (): FlowDragEdge => {
        const list = containerRef.current?.getBoundingClientRect();
        const parts = partsRef.current;
        const still = { rate: 0, room: 0 };
        if (!scroller || !list) return still;
        if (
          pointer.x < list.left - SNAP_DISTANCE ||
          pointer.x > list.right + SNAP_DISTANCE
        )
          return still;
        const box = parts?.getBoundingClientRect();
        const floating = partsFloat();
        const found = flowDragEdgeOf({
          y: pointer.y,
          frame: scroller.getBoundingClientRect(),
          // 帯が留まらない幅では、下の部品まで運べるように送る。
          content: {
            top: list.top,
            bottom: box && !floating ? box.bottom : list.bottom,
          },
          band: box && floating ? box : null,
          carried: carried >= CARRIED_DISTANCE,
        });
        if (edgeReady) return found;
        edgeReady = found.rate === 0 && !!box && pointer.y < box.top;
        return still;
      };
      const step = (now: number) => {
        const elapsed = lastFrame ? Math.min(now - lastFrame, 50) : 0;
        lastFrame = now;
        const before = { over, edge };
        const { rate, room } = locate();
        advancing = false;
        if (rate !== 0 && scroller) {
          if (
            !scrolling &&
            (edgeSince === 0 ||
              Math.abs(pointer.y - edgeY) > EDGE_STILL_DISTANCE)
          ) {
            edgeSince = now;
            edgeY = pointer.y;
          }
          if (now - edgeSince >= EDGE_DELAY_MS) {
            scrolling = true;
            const top = scroller.scrollTop;
            const distance = Math.min(
              room,
              (Math.abs(rate) * EDGE_SPEED * elapsed) / 1000,
            );
            scroller.scrollTop += Math.sign(rate) * distance;
            const moved = Math.abs(scroller.scrollTop - top);
            carried += moved;
            if (moved > 0) {
              advancing = true;
              parked = pointer;
            }
          }
        }
        if (before.over !== over || before.edge !== edge)
          setDrag((current) => current && { ...current, over, edge });
        frame = requestAnimationFrame(step);
      };

      const move = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== event.pointerId) return;
        const { clientX: x, clientY: y } = moveEvent;
        if (!active) {
          if (Math.hypot(x - startX, y - startY) < START_DISTANCE) return;
          active = true;
          // 持っている間は文字を選ばず、どこでも「つかんでいる」指の形にする。
          document.body.style.userSelect = "none";
          document.body.style.cursor = "grabbing";
          if (scroller) frame = requestAnimationFrame(step);
        }
        moveEvent.preventDefault();
        pointer = { x, y };
        locate();
        const rect = lifted.getBoundingClientRect();
        setDrag((current) => ({
          source: item.source,
          offsetX: current ? current.offsetX : startX - rect.left,
          offsetY: current ? current.offsetY : startY - rect.top,
          width: current ? current.width : rect.width,
          x,
          y,
          over,
          edge,
        }));
      };
      const finish = (drop: boolean) => {
        stop();
        if (!active) return;
        suppressClick.current = true;
        window.setTimeout(() => {
          suppressClick.current = false;
        }, 0);
        if (!drop || !over) return;
        if (over === "remove") latest.current.onDropRemove(item.source);
        else latest.current.onDropAt(item.source, over);
      };
      const up = (upEvent: PointerEvent) => {
        if (upEvent.pointerId === event.pointerId) finish(true);
      };
      const cancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId === event.pointerId) finish(false);
      };
      const key = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== "Escape" || !active) return;
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        finish(false);
      };
      // ウィンドウを離れて指を離したのを取り逃したら、持ったままにせず取り消す。
      const leave = () => finish(false);
      const stop = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("blur", leave);
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", cancel);
        document.removeEventListener("keydown", key, true);
        if (active) {
          document.body.style.userSelect = "";
          document.body.style.cursor = "";
        }
        cleanup.current = null;
        setDrag(null);
      };
      document.addEventListener("pointermove", move, { passive: false });
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", cancel);
      document.addEventListener("keydown", key, true);
      window.addEventListener("blur", leave);
      cleanup.current = stop;
    },
    [disabled, findOver, containerRef, partsRef, edgeScroll],
  );

  // 持って離した直後のクリックなら true。ボタンの onClick の頭で見る。
  const consumeDragClick = useCallback(() => suppressClick.current, []);

  return { drag, start, consumeDragClick };
}
