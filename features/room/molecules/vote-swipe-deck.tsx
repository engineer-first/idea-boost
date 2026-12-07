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
import type { DotVoteKind, NoteColor } from "@/contracts/room-protocol";
import {
  type DotVoteFeedback,
  type DotVotePhase,
  DotVoteStickerImage,
  dotVoteLabels,
} from "@/features/dot-vote";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { nextCardId } from "../logic/idea-map-card-deck";
import { useGestureHint } from "../logic/use-gesture-hint";
import {
  type SwipeAction,
  swipeActionOf,
  swipeDirectionOf,
} from "../logic/vote-swipe";

export type VoteSwipeDeckNote = {
  id: string;
  color: NoteColor;
  content: string;
  /** 自分がこの付箋に貼ったシールの数。 */
  own: Record<DotVoteKind, number>;
};

export type VoteSwipeDeckProps = {
  notes: readonly VoteSwipeDeckNote[];
  phase: DotVotePhase;
  remaining: Record<DotVoteKind, number>;
  onVote: (noteId: string, kind: DotVoteKind) => void;
  /** 自分が貼ったシールを 1 枚外す。 */
  onRemove: (noteId: string, kind: DotVoteKind) => void;
  disabled?: boolean;
  /** 貼った結果の知らせ。貼れなかったときだけ文で出す。 */
  feedback?: DotVoteFeedback | null;
  footer?: ReactNode;
};

// 指を動かしたとみなす距離（px）。これ未満で離したときは何もしない。
const DRAG_START_DISTANCE = 8;
const KINDS: readonly DotVoteKind[] = ["subjective", "objective"];
const KEY_ACTIONS: Record<string, SwipeAction> = {
  ArrowRight: "objective",
  ArrowUp: "subjective",
  ArrowDown: "later",
};

type Drag = {
  pointerId: number;
  noteId: string;
  startX: number;
  startY: number;
  moved: boolean;
};

// スマホ縦の投票（案 B）。候補の付箋を 1 枚ずつ大きなカードで読み、はらった向きでシールを貼る。
// 右は客観のシール、上は「イチオシ！」、下は「あとで」。ボタンと矢印キーでも同じことができる。
// 付箋に名前は出さない。
export function VoteSwipeDeck({
  notes,
  phase,
  remaining,
  onVote,
  onRemove,
  disabled = false,
  feedback = null,
  footer,
}: VoteSwipeDeckProps) {
  const t = useTranslations("app.voteSwipeDeck");
  const canvas = useTranslations("app.boardCanvas");
  const locale = useLocale() === "en" ? "en" : "ja";
  const labels = dotVoteLabels(phase, locale);
  const instructionsId = useId();
  const ids = notes.map((note) => note.id);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const current =
    notes.find((note) => note.id === currentId) ?? notes[0] ?? null;
  const [offset, setOffset] = useState({ dx: 0, dy: 0 });
  const dragRef = useRef<Drag | null>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef<SwipeAction | null>(null);
  const hint = useGestureHint("vote-swipe");

  const empty = current === null;
  // 動かしている間にカードが無くなると指を離す合図が届かないので、残った動きを捨てる。
  useEffect(() => {
    if (!empty) return;
    dragRef.current = null;
    pendingRef.current = null;
    setOffset({ dx: 0, dy: 0 });
  }, [empty]);

  if (current === null) return null;
  const position = ids.indexOf(current.id) + 1;
  const style = NOTE_COLOR_STYLES[current.color];
  const canVote = (kind: DotVoteKind) => !disabled && remaining[kind] > 0;

  const reset = () => {
    dragRef.current = null;
    pendingRef.current = null;
    setOffset({ dx: 0, dy: 0 });
  };

  // iPhone の Safari は Web から振動できないため、カードを小さく揺らして知らせる。
  const nudge = () => {
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    cardRef.current?.animate?.(
      [
        { translate: "0 0" },
        { translate: "-3px 0" },
        { translate: "3px 0" },
        { translate: "0 0" },
      ],
      { duration: 180, composite: "add" },
    );
  };

  const act = (action: SwipeAction) => {
    if (disabled) return;
    if (action === "later") {
      hint.dismiss();
      reset();
      setCurrentId(nextCardId(ids, current.id));
      return;
    }
    if (!canVote(action)) {
      reset();
      nudge();
      return;
    }
    hint.dismiss();
    onVote(current.id, action);
    reset();
    setCurrentId(nextCardId(ids, current.id));
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0) return;
    if (dragRef.current && dragRef.current.pointerId !== event.pointerId)
      return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      noteId: current.id,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_START_DISTANCE) return;
    drag.moved = true;
    const pending = swipeActionOf(swipeDirectionOf({ dx, dy }));
    // はらえる所まで動いたら、離す前に一度だけ揺らして知らせる。
    if (pending !== null && pending !== pendingRef.current) nudge();
    pendingRef.current = pending;
    setOffset({ dx, dy });
  };

  const finishDrag = (
    event: PointerEvent<HTMLButtonElement>,
    cancel: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (cancel || !drag.moved || drag.noteId !== current.id) {
      reset();
      return;
    }
    const action = swipeActionOf(
      swipeDirectionOf({
        dx: event.clientX - drag.startX,
        dy: event.clientY - drag.startY,
      }),
    );
    if (action === null) {
      reset();
      return;
    }
    act(action);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const action = KEY_ACTIONS[event.key];
    if (!action || disabled) return;
    event.preventDefault();
    act(action);
  };

  const pending = swipeActionOf(swipeDirectionOf(offset));
  const pendingLabel =
    pending === null
      ? null
      : pending === "later"
        ? t("later")
        : labels[pending];
  const ownKinds = KINDS.filter((kind) => current.own[kind] > 0);

  return (
    <section
      aria-label={t("label")}
      className="pointer-events-auto relative w-full max-w-[26rem] rounded-2xl bg-background px-3 py-2 shadow-tool"
      data-testid="vote-swipe-deck"
    >
      {/* 貼れなかったときの知らせ。投票パレットと同じく、空でも読み上げの領域は残して確実に読み上げ、
          出すときは箱の上に浮かべて箱の高さを変えない。 */}
      <p
        role="status"
        aria-live="polite"
        className={
          feedback?.state === "failed"
            ? "pointer-events-none absolute inset-x-3 bottom-full mb-2 rounded-lg border border-border bg-background px-3 py-2 text-sm leading-snug text-foreground shadow-tool"
            : "sr-only"
        }
      >
        {feedback?.state === "failed" ? feedback.message : null}
      </p>
      <div className="relative">
        {hint.visible ? (
          <div
            role="note"
            // 案内はカードに重ねて出し、操作の箱の高さを変えない（盤面の全体表示がずれないように）。
            // 重ねても指の動きはカードへ通す。
            className="pointer-events-none absolute inset-y-0 left-1/2 z-10 flex [@media(max-height:560px)]:hidden w-[min(18rem,100%)] -translate-x-1/2 flex-col justify-center gap-1 rounded-note bg-muted/95 px-3 py-2 text-sm"
          >
            <p>
              {t("hint", {
                objective: labels.objective,
                subjective: labels.subjective,
              })}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="pointer-events-auto h-8 self-end"
              onClick={hint.dismiss}
            >
              {t("hintDismiss")}
            </Button>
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
          data-testid="vote-swipe-card"
          className="relative mx-auto block h-24 w-[min(18rem,100%)] overflow-hidden [@media(max-height:560px)]:h-10 [@media(max-height:560px)]:py-2 [@media(max-height:560px)]:text-sm cursor-grab touch-none rounded-note px-4 py-3 text-left text-base leading-snug break-words shadow-tool outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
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
        >
          <span className="line-clamp-3 [@media(max-height:560px)]:line-clamp-1">
            {current.content || canvas("noContent")}
          </span>
          {pendingLabel !== null ? (
            <span
              aria-hidden="true"
              data-testid="vote-swipe-pending"
              className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-bold text-foreground"
            >
              {pendingLabel}
            </span>
          ) : null}
        </button>
      </div>
      <p id={instructionsId} className="sr-only">
        {t("keyboard", {
          objective: labels.objective,
          subjective: labels.subjective,
        })}
      </p>
      {/* 何枚目かと貼ったシールの段。シールが無いときも高さを変えず、盤面の全体表示をずらさない。 */}
      <div className="mt-1 flex h-9 items-center justify-between gap-2 [@media(max-height:560px)]:h-7">
        <p className="shrink-0 text-sm font-bold text-muted-foreground tabular-nums">
          {t("count", { current: position, total: ids.length })}
        </p>
        {ownKinds.length > 0 ? (
          <fieldset className="flex min-w-0 flex-nowrap items-center justify-end gap-1 overflow-hidden text-xs text-muted-foreground">
            <legend className="sr-only">{t("own")}</legend>
            <span aria-hidden="true">{t("own")}</span>
            {ownKinds.map((kind) =>
              Array.from({ length: current.own[kind] }, (_, index) => (
                <Button
                  // 同じ種類のシールは見分けが要らないので、並びの番号で区別する。
                  // biome-ignore lint/suspicious/noArrayIndexKey: 同じ種類のシールは並びでしか区別しない
                  key={`${kind}-${index}`}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 gap-1 px-2"
                  disabled={disabled}
                  aria-label={t("remove", { sticker: labels[kind] })}
                  onClick={() => onRemove(current.id, kind)}
                >
                  <DotVoteStickerImage kind={kind} />
                  <span aria-hidden="true">×</span>
                </Button>
              )),
            )}
          </fieldset>
        ) : null}
      </div>
      <div className="mt-1 grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant="secondary"
          className="h-auto min-h-11 flex-col gap-0 px-2 py-1 text-sm"
          disabled={disabled || ids.length < 2}
          onClick={() => act("later")}
        >
          {t("later")}
          <span aria-hidden="true" className="text-xs">
            ↓
          </span>
        </Button>
        {(["subjective", "objective"] as const).map((kind) => (
          <Button
            key={kind}
            type="button"
            variant="outline"
            className="h-auto min-h-11 flex-col gap-0 px-2 py-1"
            disabled={!canVote(kind)}
            aria-label={t("voteWithRemaining", {
              sticker: labels[kind],
              count: remaining[kind],
            })}
            onClick={() => act(kind)}
          >
            <span className="text-sm leading-tight font-bold whitespace-normal">
              {labels[kind]}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              <span aria-hidden="true">
                {kind === "subjective" ? "↑ " : "→ "}
              </span>
              {t("remaining", { count: remaining[kind] })}
            </span>
          </Button>
        ))}
      </div>
      {footer}
    </section>
  );
}
