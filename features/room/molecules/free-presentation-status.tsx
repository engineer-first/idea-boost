"use client";

// フリーボードの発表（ADR 0048）の、右上の「いま誰の発表か・何人目か」と順番の欄。
// - 押すと順番が開き、まだの人の行は持って動かすか Alt＋↑↓ で並べ替えられる（つまみは出さず、行全体を持つ）。
// - 発表者は隣の「次の人へ」（最後の人は「発表を終える」）で自分の番を終える。
// - ほかの人は、発表者がいない・終え忘れたときに欄の中の「パス」で次へ送れる。つながっている人を送るときは確かめる。
// - 誰でも「発表をやめる」でいつでもやめられる。全員の番が終わったら結果を見せ、「閉じる」で片付ける。
// - 発表ごとに投資するとき（ADR 0049）は、途中は自分が入れた額だけ、締め切った後は案ごとの合計を行に出す。
//   全員の番が終わったら「投資を締め切る」で最後の案を締め切る。
import { ArrowRight, Check, Minus, Presentation } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  FreeInvestmentEntry,
  FreeInvestmentTotal,
} from "@/contracts/free-investment";
import type {
  FreePresentationResult,
  FreePresentationState,
} from "@/contracts/free-presentation";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { MemberAvatar } from "@/features/room-members";
import { cn } from "@/lib/utils";

export type FreePresentationStatusProps = {
  presentation: FreePresentationState;
  currentUserId: string;
  /** 今いる参加者。顔と色を引き、いない人は「抜けた」と出す。 */
  members: readonly ProtocolMember[];
  connectedUserIds?: readonly string[];
  disabled?: boolean;
  onAdvance: (outcome: FreePresentationResult) => void;
  /** まだの人を順番の toIndex の所へ動かす。 */
  onMove: (userId: string, toIndex: number) => void;
  onStop: () => void;
  /** 発表ごとの投資。投資なしの発表では渡さない。 */
  investment?: FreePresentationInvestmentProps;
};

export type FreePresentationInvestmentProps = {
  /** 自分が入れた額。途中で見えるのはこれだけ。 */
  mine: readonly FreeInvestmentEntry[];
  /** この発表を締め切った後の、案ごとの合計。締め切る前は null。 */
  totals: readonly FreeInvestmentTotal[] | null;
  /** 最後の案を締め切る。 */
  onClose: () => void;
};

/** 持ち上げたと見なす動きの幅。これより小さい動きは押しただけとして扱う。 */
const DRAG_THRESHOLD_PX = 4;
/** 指で行を持ち上げるまでの長押しの長さ。それより前に動かした指は、欄のスクロールとして扱う。 */
const TOUCH_HOLD_MS = 300;
/** 長押しの間に許す指のぶれ。これより動いたらスクロールとみなして持ち上げない。 */
const TOUCH_SLOP_PX = 8;

type Drag = {
  userId: string;
  pointerId: number;
  /** 指なら長押しで持ち上げ、それまでは欄のスクロールに譲る。 */
  touch: boolean;
  startY: number;
  dy: number;
  lifted: boolean;
  /** 入る所（順番の位置。この行の前に入る）。 */
  gap: number | null;
};

export function FreePresentationStatus({
  presentation,
  currentUserId,
  members,
  connectedUserIds,
  disabled = false,
  onAdvance,
  onMove,
  onStop,
  investment,
}: FreePresentationStatusProps) {
  const t = useTranslations("app.freePresentation");
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const [passTarget, setPassTarget] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // キーボードで動かした行に、描き直した後もフォーカスを残す。
  const focusAfterMove = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearHold = () => {
    if (holdTimer.current === null) return;
    clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  const cancelDrag = () => {
    clearHold();
    setDrag(null);
  };
  // 欄を閉じるときは、持ち上げていた行も元に戻す。
  const closeOrder = () => {
    cancelDrag();
    setOpen(false);
  };
  useEffect(
    () => () => {
      if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    },
    [],
  );

  const { order, currentIndex, results, status } = presentation;
  const active = status === "active" && currentIndex !== null;
  const current = active ? order[currentIndex] : undefined;
  const isPresenter = current?.userId === currentUserId;
  const isLast = active && currentIndex === order.length - 1;
  const memberOf = (userId: string) =>
    members.find((member) => member.userId === userId);
  // 名前を変えた人は今の名前で出す。退会して名前が消えた人は「抜けた人」。
  const nameOf = (entry: { userId: string; name: string }) =>
    memberOf(entry.userId)?.name || entry.name || t("formerMember");
  const firstWaiting = active ? currentIndex + 1 : order.length;
  const canReorder = active && !disabled;
  const passConfirmOpen =
    active && passTarget !== null && passTarget === current?.userId;

  // 指で持ち上げた後は、動かしても欄をスクロールさせない（行は pan-y のままなので、ここで止める）。
  const touchLifted = Boolean(drag?.touch && drag.lifted);
  // 番が進んで持っていた人がまだの人でなくなった・つながらなくなったら、持ち上げをやめる。
  const dragStillWaiting =
    drag !== null &&
    canReorder &&
    order.findIndex((entry) => entry.userId === drag.userId) >= firstWaiting;
  useEffect(() => {
    if (drag === null || dragStillWaiting) return;
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    setDrag(null);
  }, [drag, dragStillWaiting]);
  useEffect(() => {
    const list = listRef.current;
    if (!touchLifted || !list) return;
    const stop = (event: TouchEvent) => event.preventDefault();
    list.addEventListener("touchmove", stop, { passive: false });
    return () => list.removeEventListener("touchmove", stop);
  }, [touchLifted]);

  useEffect(() => {
    const userId = focusAfterMove.current;
    if (!userId) return;
    focusAfterMove.current = null;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-user-id="${userId}"]`)
      ?.focus();
  });

  const statusOf = (index: number, userId: string) => {
    const result = results[index];
    if (result === "done") return t("done");
    if (result === "passed") return t("passed");
    if (!memberOf(userId)) return t("left");
    if (index === currentIndex && active) return t("presenting");
    return t("waiting");
  };

  const requestPass = () => {
    if (!current) return;
    const connected =
      connectedUserIds === undefined ||
      connectedUserIds.includes(current.userId);
    // 離れている人はすぐ送る。つながっている人を送るときは、間違いでないか確かめる。
    if (connected && memberOf(current.userId)) {
      closeOrder();
      setPassTarget(current.userId);
    } else onAdvance("passed");
  };

  const moveBy = (userId: string, index: number, delta: -1 | 1) => {
    const to = index + delta;
    if (to < firstWaiting || to >= order.length) return;
    focusAfterMove.current = userId;
    onMove(userId, to);
    setAnnouncement(
      t("moved", { name: nameOf(order[index]), position: String(to + 1) }),
    );
  };

  // 指の位置から、入る所（この位置の行の前）を決める。まだの人の行の間だけ。
  // 持ち上げた行は動いた位置で測られるので、入る所の判定には使わない。
  const gapAt = (clientY: number): number => {
    const rows = [
      ...(listRef.current?.querySelectorAll<HTMLElement>(
        "[data-waiting]:not([data-dragging])",
      ) ?? []),
    ];
    let gap = firstWaiting;
    for (const row of rows) {
      const box = row.getBoundingClientRect();
      if (clientY > box.top + box.height / 2)
        gap = Number(row.dataset.index) + 1;
    }
    return gap;
  };

  const onRowPointerDown = (
    event: PointerEvent<HTMLLIElement>,
    userId: string,
  ) => {
    if (!canReorder || event.button !== 0) return;
    const touch = event.pointerType === "touch";
    const { pointerId, clientY } = event;
    if (!touch) {
      try {
        event.currentTarget.setPointerCapture?.(pointerId);
      } catch {
        // 押されていない指の番号（合成したイベントなど）では掴めないが、並べ替えは続けられる。
      }
    }
    clearHold();
    if (touch) {
      holdTimer.current = setTimeout(() => {
        holdTimer.current = null;
        setDrag((value) =>
          value?.pointerId === pointerId
            ? { ...value, lifted: true, gap: gapAt(value.startY + value.dy) }
            : value,
        );
      }, TOUCH_HOLD_MS);
    }
    setDrag({
      userId,
      pointerId,
      touch,
      startY: clientY,
      dy: 0,
      lifted: false,
      gap: null,
    });
  };
  const onRowPointerMove = (event: PointerEvent<HTMLLIElement>) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dy = event.clientY - drag.startY;
    if (drag.touch && !drag.lifted) {
      // 長押しの前に指が動いたら、欄のスクロールに譲る。
      if (Math.abs(dy) > TOUCH_SLOP_PX) cancelDrag();
      else setDrag({ ...drag, dy });
      return;
    }
    const lifted = drag.lifted || Math.abs(dy) >= DRAG_THRESHOLD_PX;
    setDrag({ ...drag, dy, lifted, gap: lifted ? gapAt(event.clientY) : null });
  };
  const onRowPointerUp = (event: PointerEvent<HTMLLIElement>) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    clearHold();
    const from = order.findIndex((entry) => entry.userId === drag.userId);
    if (drag.lifted && drag.gap !== null && from >= 0) {
      const to = drag.gap > from ? drag.gap - 1 : drag.gap;
      if (to !== from) onMove(drag.userId, to);
    }
    setDrag(null);
  };
  const onRowKeyDown = (
    event: KeyboardEvent<HTMLLIElement>,
    userId: string,
    index: number,
  ) => {
    if (!canReorder || !event.altKey) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      moveBy(userId, index, event.key === "ArrowUp" ? -1 : 1);
    }
  };

  const draggedIndex = drag?.lifted
    ? order.findIndex((entry) => entry.userId === drag.userId)
    : -1;
  // 入る所が今の場所と変わらないときは、線を出さない。
  const visibleGap =
    drag?.lifted &&
    drag.gap !== null &&
    drag.gap !== draggedIndex &&
    drag.gap !== draggedIndex + 1
      ? drag.gap
      : null;
  const currentMember = current ? memberOf(current.userId) : undefined;
  const invest = investment ? presentation.invest : undefined;
  const investClosed = Boolean(invest?.closed);
  const canCloseInvest = Boolean(invest && !invest.closed && !active);
  // 行に出す額。途中は自分が入れた額、締め切った後は案ごとの合計。
  const investAmountOf = (index: number, name: string) => {
    if (!invest || !investment || results[index] !== "done") return null;
    if (investClosed) {
      const total = investment.totals?.find(
        (entry) => entry.turnIndex === index,
      );
      return total
        ? {
            amount: total.amount,
            label: t("investTotal", { name, amount: String(total.amount) }),
            total: true,
          }
        : null;
    }
    const mine = investment.mine.find((entry) => entry.turnIndex === index);
    return mine
      ? {
          amount: mine.amount,
          label: t("investMine", { name, amount: String(mine.amount) }),
          total: false,
        }
      : null;
  };

  return (
    <div className="flex min-w-0 shrink-0 items-center gap-1.5">
      <Popover
        open={open}
        onOpenChange={(value) => {
          if (value) setOpen(true);
          else closeOrder();
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-10 min-w-0 shrink-0 gap-2 rounded-lg border-border bg-primary-soft px-2 text-left hover:bg-primary-soft hover:border-primary max-[639px]:gap-1.5 max-[639px]:px-1.5"
            aria-label={
              active
                ? t("triggerActive", {
                    name: current ? nameOf(current) : "",
                    turn: String((currentIndex ?? 0) + 1),
                    total: String(order.length),
                  })
                : t("triggerFinished")
            }
            data-testid="free-presentation-trigger"
          >
            {current ? (
              <MemberAvatar
                name={nameOf(current)}
                avatarId={currentMember?.avatarId}
                color={currentMember?.color ?? "yellow"}
                size={26}
              />
            ) : (
              <Presentation aria-hidden="true" />
            )}
            <span aria-hidden="true" className="min-w-0 leading-tight">
              <span className="block text-xs font-bold text-primary-strong tabular-nums">
                {active
                  ? t("turn", {
                      turn: String((currentIndex ?? 0) + 1),
                      total: String(order.length),
                    })
                  : t("finished")}
              </span>
              {current ? (
                <span className="block max-w-24 truncate text-xs font-semibold text-foreground max-[639px]:hidden">
                  {isPresenter ? t("you") : nameOf(current)}
                </span>
              ) : null}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          collisionPadding={16}
          className="flex max-h-[calc(100dvh-2rem)] w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 overflow-y-auto"
          aria-label={t("order")}
        >
          <div>
            <p className="text-base font-semibold">{t("order")}</p>
            {active ? (
              <p id={hintId} className="sr-only">
                {t("reorderHint")}
              </p>
            ) : null}
          </div>
          <ol
            ref={listRef}
            className="flex flex-col"
            data-holding={drag?.lifted || undefined}
          >
            {order.map((entry, index) => {
              const member = memberOf(entry.userId);
              const waiting = active && index >= firstWaiting;
              const dragging = draggedIndex === index;
              const isCurrent = active && index === currentIndex;
              return (
                <li
                  key={entry.userId}
                  data-user-id={entry.userId}
                  data-index={index}
                  data-waiting={waiting || undefined}
                  data-current={isCurrent || undefined}
                  data-dragging={dragging || undefined}
                  tabIndex={waiting && canReorder ? 0 : undefined}
                  aria-describedby={waiting ? hintId : undefined}
                  onPointerDown={
                    waiting
                      ? (event) => onRowPointerDown(event, entry.userId)
                      : undefined
                  }
                  onPointerMove={waiting ? onRowPointerMove : undefined}
                  onPointerUp={waiting ? onRowPointerUp : undefined}
                  onPointerCancel={waiting ? cancelDrag : undefined}
                  onKeyDown={
                    waiting
                      ? (event) => onRowKeyDown(event, entry.userId, index)
                      : undefined
                  }
                  style={
                    dragging
                      ? { transform: `translateY(${drag?.dy ?? 0}px)` }
                      : undefined
                  }
                  className={cn(
                    "relative flex min-h-11 items-center gap-2 rounded-md px-1.5 text-base",
                    isCurrent && "bg-primary-soft font-semibold",
                    waiting &&
                      canReorder &&
                      "cursor-grab touch-pan-y select-none [-webkit-touch-callout:none] hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary",
                    drag?.lifted && !dragging && "hover:bg-transparent",
                    dragging &&
                      "z-10 cursor-grabbing bg-background shadow-tool hover:bg-background",
                  )}
                >
                  {visibleGap === index ? <InsertLine /> : null}
                  <span className="w-5 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                  <span className="relative flex shrink-0">
                    <MemberAvatar
                      name={nameOf(entry)}
                      avatarId={member?.avatarId}
                      color={member?.color ?? "yellow"}
                      size={28}
                      isConnected={
                        member
                          ? connectedUserIds?.includes(entry.userId)
                          : undefined
                      }
                      isVotingComplete={results[index] === "done"}
                      completionLabel={t("done")}
                    />
                    {results[index] === "passed" ? (
                      <span
                        className="absolute -right-1 -bottom-1 inline-flex size-3.5 items-center justify-center rounded-full border border-background bg-muted-foreground text-background"
                        aria-hidden="true"
                      >
                        <Minus className="size-2.5" />
                      </span>
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    {nameOf(entry)}
                    {entry.userId === currentUserId ? (
                      <span className="ml-1 text-xs text-muted-foreground">
                        {t("youSuffix")}
                      </span>
                    ) : null}
                  </span>
                  <InvestAmount value={investAmountOf(index, nameOf(entry))} />
                  <span
                    className={cn(
                      "shrink-0 text-sm",
                      isCurrent
                        ? "font-bold text-primary-strong"
                        : "text-muted-foreground",
                    )}
                  >
                    {statusOf(index, entry.userId)}
                  </span>
                  {visibleGap === order.length && index === order.length - 1 ? (
                    <InsertLine end />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <span className="sr-only" aria-live="polite">
            {announcement}
          </span>
          {investClosed ? (
            <p className="text-sm text-muted-foreground">
              {t("investClosedNote")}
            </p>
          ) : null}
          <div className="flex items-center gap-2 border-t border-border pt-3">
            {canCloseInvest ? (
              <Button
                type="button"
                size="sm"
                disabled={disabled}
                onClick={() => investment?.onClose()}
              >
                {t("investClose")}
              </Button>
            ) : null}
            {active && !isPresenter && current ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                aria-label={t("passMember", { name: nameOf(current) })}
                onClick={requestPass}
              >
                {t("pass")}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              disabled={disabled}
              onClick={() => {
                closeOrder();
                onStop();
              }}
            >
              {active ? t("stop") : t("close")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {isPresenter ? (
        <Button
          type="button"
          className="h-10 shrink-0 gap-1.5 px-3 text-sm max-[639px]:w-10 max-[639px]:px-0"
          disabled={disabled}
          onClick={() => onAdvance("done")}
        >
          {/* スマホ幅ではヘッダーに収まるよう絵だけにし、名前は読み上げに残す。 */}
          {isLast ? (
            <Check aria-hidden="true" />
          ) : (
            <ArrowRight aria-hidden="true" />
          )}
          <span className="max-[639px]:sr-only">
            {isLast ? t("end") : t("next")}
          </span>
        </Button>
      ) : null}
      <AlertDialog
        open={passConfirmOpen}
        onOpenChange={(value) => {
          if (!value) setPassTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("passConfirm", { name: current ? nameOf(current) : "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("passConnected", { name: current ? nameOf(current) : "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">
              {t("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={disabled}
              onClick={() => {
                setPassTarget(null);
                onAdvance("passed");
              }}
            >
              {t("pass")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** 順番の行に出す、自分が入れた額か案の合計。 */
function InvestAmount({
  value,
}: {
  value: { amount: number; label: string; total: boolean } | null;
}) {
  const t = useTranslations("app.freePresentation");
  if (!value) return null;
  return (
    <span
      role="img"
      aria-label={value.label}
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-sm tabular-nums",
        value.total
          ? "bg-primary-soft font-bold text-primary-strong"
          : "text-muted-foreground",
      )}
    >
      {t("investAmount", { amount: String(value.amount) })}
    </span>
  );
}

/** 持っている行が入る所の線。左端の丸で「ここに入る」を示す。 */
function InsertLine({ end = false }: { end?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-testid="free-presentation-insert-line"
      className={cn(
        "pointer-events-none absolute right-1 left-1 h-0.5 rounded-full bg-primary before:absolute before:-top-[3px] before:-left-1 before:size-2 before:rounded-full before:bg-primary",
        end ? "-bottom-px" : "-top-px",
      )}
    />
  );
}
