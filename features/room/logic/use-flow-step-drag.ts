import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

// 流れの一覧で、行や部品を指（マウス・ペン）で持って動かす。
// 入れられる所（targets）は呼び出し側が純粋なロジック（flow-step-order）で決め、
// ここは「どの線の近くにいるか」と「部品の一覧の上にいるか」だけを見る。
// 4px 動くまでは持たないので、押すだけ（クリック）は今までどおりボタンとして働く。

const START_DISTANCE = 4;
// 挿入線からこの距離までなら、そこへ入れる。
const SNAP_DISTANCE = 48;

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
};

export type UseFlowStepDragOptions<Source> = {
  // 行の間の要素（data-flow-gap）と部品の一覧を探す範囲。
  containerRef: RefObject<HTMLElement | null>;
  partsRef: RefObject<HTMLElement | null>;
  // 部品の一覧が流れの上に重なっているか。重なっていれば、その上は流れの中と数えない。
  partsOverlap?: boolean;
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

export function useFlowStepDrag<Source>({
  containerRef,
  partsRef,
  partsOverlap = false,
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
      y: number,
    ): FlowDragState<Source>["over"] => {
      const parts = partsRef.current?.getBoundingClientRect();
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

      const move = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== event.pointerId) return;
        const { clientX: x, clientY: y } = moveEvent;
        if (!active) {
          if (Math.hypot(x - startX, y - startY) < START_DISTANCE) return;
          active = true;
          // 持っている間は文字を選ばず、どこでも「つかんでいる」指の形にする。
          document.body.style.userSelect = "none";
          document.body.style.cursor = "grabbing";
        }
        moveEvent.preventDefault();
        over = findOver(item, x, y);
        const rect = lifted.getBoundingClientRect();
        setDrag((current) => ({
          source: item.source,
          offsetX: current ? current.offsetX : startX - rect.left,
          offsetY: current ? current.offsetY : startY - rect.top,
          width: current ? current.width : rect.width,
          x,
          y,
          over,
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
    [disabled, findOver],
  );

  // 持って離した直後のクリックなら true。ボタンの onClick の頭で見る。
  const consumeDragClick = useCallback(() => suppressClick.current, []);

  return { drag, start, consumeDragClick };
}
