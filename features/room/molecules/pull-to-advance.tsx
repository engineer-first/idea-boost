"use client";

import { ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { type PointerEvent, useId, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useGestureHint } from "../logic/use-gesture-hint";

/** これだけ上へ引いて離すと進む（px）。 */
export const PULL_ADVANCE_DISTANCE = 64;
// 指を動かしたとみなす距離（px）。これ未満で離したときは、押したとして確かめる画面を出す。
const DRAG_START_DISTANCE = 8;
// つまみが指についてくる上限（px）。
const MAX_LIFT = 96;

export type PullToAdvanceProps = {
  /** 次のステップの名前（「投票」など）。 */
  nextLabel: string;
  disabled: boolean;
  /** 進めない理由のうち、文で出すもの（「再接続中…」）。 */
  waitingLabel?: string | null;
  /** 目を向けてほしいとき（条件がそろった・止めた後）に色を付ける。 */
  emphasized?: boolean;
  /** 進む。押すと全員に予告が出る（ADR 0037）。 */
  onAdvance: () => void;
};

type Drag = { pointerId: number; startY: number; moved: boolean };

// スマホ縦の「次のステップへ」（案 B）。画面の下端のつまみを上へ引いて離すと進み、
// 押したときは誤って進まないよう確かめてから進む。どちらも全員に予告の帯が出て、
// そこで止められる。
export function PullToAdvance({
  nextLabel,
  disabled,
  waitingLabel = null,
  emphasized = false,
  onAdvance,
}: PullToAdvanceProps) {
  const t = useTranslations("app.pullToAdvance");
  const [lift, setLift] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const dragRef = useRef<Drag | null>(null);
  // 引いて離した直後にブラウザが送る click では、確かめる画面を出さない。
  const suppressClickRef = useRef(false);
  const handleRef = useRef<HTMLButtonElement>(null);
  const hint = useGestureHint("pull-advance", !disabled);
  const waitingId = useId();
  // 引いている途中で進めなくなったら（ほかの人が進めたなど）、離すと進むとは見せない。
  const ready = !disabled && lift >= PULL_ADVANCE_DISTANCE;

  // iPhone の Safari は Web から振動できないため、つまみを小さく揺らして知らせる。
  const nudge = () => {
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    handleRef.current?.animate?.(
      [
        { translate: "0 0" },
        { translate: "-3px 0" },
        { translate: "3px 0" },
        { translate: "0 0" },
      ],
      { duration: 180, composite: "add" },
    );
  };

  const advance = () => {
    hint.dismiss();
    onAdvance();
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0) return;
    // 大きく引いた後は click が来ないことがあるので、押し始めるたびに前の抑止を外す。
    suppressClickRef.current = false;
    // つまみに触れたら、初めての案内は役目を終えたとして閉じる。
    hint.dismiss();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const up = drag.startY - event.clientY;
    if (!drag.moved && Math.abs(up) < DRAG_START_DISTANCE) return;
    drag.moved = true;
    const next = Math.min(Math.max(up, 0), MAX_LIFT);
    // 離すと進む所を越えたら、一度だけ揺らして知らせる。
    if (next >= PULL_ADVANCE_DISTANCE && lift < PULL_ADVANCE_DISTANCE) nudge();
    setLift(next);
  };

  const finishDrag = (
    event: PointerEvent<HTMLButtonElement>,
    cancel: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setLift(0);
    if (!drag.moved) return;
    suppressClickRef.current = true;
    if (cancel || disabled) return;
    if (drag.startY - event.clientY >= PULL_ADVANCE_DISTANCE) advance();
  };

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (disabled) return;
    setConfirming(true);
  };

  const label = disabled && waitingLabel ? waitingLabel : null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center px-3 pb-[env(safe-area-inset-bottom)]"
      data-pull-advance=""
      data-testid="pull-to-advance"
    >
      <button
        ref={handleRef}
        type="button"
        aria-label={t("name", { next: nextLabel })}
        aria-disabled={disabled || undefined}
        aria-describedby={label ? waitingId : undefined}
        data-emphasized={(!disabled && emphasized) || undefined}
        data-ready={ready || undefined}
        className="pointer-events-auto flex h-14 w-full [@media(max-height:560px)]:h-10 max-w-[26rem] touch-none flex-col items-center justify-center gap-0.5 rounded-t-2xl border border-b-0 border-border bg-background text-sm font-bold text-foreground shadow-tool outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:text-muted-foreground data-emphasized:border-primary data-emphasized:text-primary data-ready:bg-primary data-ready:text-primary-foreground"
        style={{ transform: `translateY(${-lift}px)` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => finishDrag(event, false)}
        onPointerCancel={(event) => finishDrag(event, true)}
        onClick={handleClick}
      >
        {/* 初めての 1 回だけ、矢印の代わりに指の動きの短い案内を出す。重ねて出さず、つまみの高さも変えない。 */}
        {hint.visible ? (
          <span
            aria-hidden="true"
            className="text-xs font-normal text-muted-foreground [@media(max-height:560px)]:hidden"
          >
            {t("hint")}
          </span>
        ) : (
          <ChevronUp
            aria-hidden="true"
            className="size-5 [@media(max-height:560px)]:hidden"
          />
        )}
        <span id={waitingId} aria-hidden="true">
          {label ??
            (ready
              ? t("release", { next: nextLabel })
              : t("label", { next: nextLabel }))}
        </span>
      </button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("confirmTitle", { next: nextLabel })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={disabled} onClick={advance}>
              {t("confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
