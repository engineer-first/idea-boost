"use client";

// フリーボードの右上の「タイマー・投票・決定」。薄い主色の札 1 つ（時計の絵と時刻）を押すと、右上の帯の右端にそろえた欄が 1 枚開く。
// 欄の中は、いつも同じ順（タイマー → 発表 → 投票 → グループ分け → 決定）。これから足す道具も、札を増やさず欄の中の行として足す。
// 5 分のタイマーも投票も、開いて 1 回押せば始まる（2 クリック）。閉じても、残り時間・一時停止・時間切れと、投票中・決定中が札に出る。
// タイマーは目安なので、計っている間も +1 分・一時停止・リセットができる（RoomDO はフリーボードでだけ受ける）。
import {
  CheckCircle2,
  Group,
  Lock,
  LockOpen,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Stamp,
  Timer,
  Undo2,
  Vote,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import {
  FREE_INVESTMENT_BUDGETS,
  FREE_INVESTMENT_DEFAULT_BUDGET,
  type FreeInvestmentBudget,
} from "@/contracts/free-investment";
import {
  TIMER_MAX_DURATION_MS,
  type TimerState,
} from "@/contracts/room-protocol";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";
import { getRoomTimerDisplay } from "../logic/room-timer-display";

const MINUTE_MS = 60_000;
/** 始める前に選べる長さの候補。既定は 5 分。 */
const DURATION_CHOICES_MIN = [1, 3, 5, 10] as const;
const DEFAULT_DURATION_MS = 5 * MINUTE_MS;
const MAX_DURATION_MS = 60 * MINUTE_MS;

/** フリーボードの決定するモード。工程ではなく、投票と同じくいつでも入って抜ける。 */
export type FreeBoardDecideProps = {
  deciding: boolean;
  /** 決めたアイデアの本文。まだ決めていなければ null。 */
  decisionContent: string | null;
  /** 決められる付箋があり、まだ決めていないとき。 */
  canStart: boolean;
  onToggle: () => void;
  /** 決定を取り消す。成果を出した後は渡さない。 */
  onClear?: () => void;
};

/** フリーボードのグループ分けを使うか。切ってもグループは消えず、入れ直すと同じ形で出る。 */
export type FreeBoardGroupingProps = {
  on: boolean;
  /** このグループで確定し、グループを変えない。切っても確定は残る。 */
  locked: boolean;
  disabled: boolean;
  onToggle: () => void;
  onLockToggle: () => void;
};

/** フリーボードの発表（ADR 0048）。始めた後の順番と番の送りは、右上の発表の欄で扱う。 */
export type FreeBoardPresentationProps = {
  presenting: boolean;
  /** 発表ごとの投資（ADR 0049）の途中か。投票とは同時に使わない。 */
  investing?: boolean;
  /** 持ち金を渡すと、発表ごとに投資する発表を始める。 */
  onStart: (investBudget?: FreeInvestmentBudget) => void;
  onStop: () => void;
};

export type FreeBoardSessionControlProps = {
  timer: TimerState;
  serverOffsetMs: number;
  /** つながっていないときなど。タイマーも投票も押せない。 */
  disabled: boolean;
  voting: boolean;
  onStart: (durationMs: number) => void;
  onPause: () => void;
  onResume: () => void;
  onExtend: () => void;
  onReset: () => void;
  onVoteToggle: () => void;
  decide?: FreeBoardDecideProps;
  grouping?: FreeBoardGroupingProps;
  presentation?: FreeBoardPresentationProps;
  /** 外（キャラが差し出す道具）から欄を開く頼み。key が変わるたびに欄を開く。節の順は変えない。 */
  openRequest?: { tool: FreeBoardTool; key: number } | null;
  now?: () => number;
};

const systemNow = () => Date.now();

/** 外（キャラ）が差し出す道具。どれを頼まれても同じ欄を開く。 */
export type FreeBoardTool = "timer" | "vote" | "decide";
// 欄の中の節。先頭はいつもタイマーで、その下に行の節をこの順に並べる
// （押した道具で順を変えると、開くたびに見え方が変わって迷うため）。これから足す道具も、ここに足すと欄に並ぶ。
type PanelSection = FreeBoardTool | "present" | "grouping";
const ROW_SECTION_ORDER: readonly Exclude<PanelSection, "timer">[] = [
  "present",
  "vote",
  "grouping",
  "decide",
];

// 欄の線を減らす（2026-12-12 のオーナーの指摘）。節は区切り線も見出しも置かず、余白で分ける。
// タイマーは淡い面の上に大きな時刻を出し、主役（「始める」「再開」）だけ主色で強くする。
// 発表・投票・グループ分け・決定は、面も枠もない行（絵と文言）にする。投資のスイッチのオンも主色を使わず文字の色で塗る。
// 押せない間も破線の枠は付けず、薄くして示す。
const quietDisabled =
  "disabled:border-transparent disabled:border-solid disabled:bg-transparent disabled:opacity-50";
const sectionClass = "flex flex-col gap-0.5";
const rowClass = cn(
  "h-10 w-full justify-start gap-2.5 px-2.5 text-sm font-normal [&_svg]:text-muted-foreground",
  quietDisabled,
);
const noteClass = "px-2.5 pb-1 text-xs text-muted-foreground";
// 淡い面の上の長さの候補。選んだものだけ白く浮かせる。
const choiceClass =
  "h-8 flex-1 text-sm tabular-nums text-muted-foreground hover:bg-background/70 aria-pressed:bg-background aria-pressed:font-bold aria-pressed:text-foreground aria-pressed:shadow-xs";

export function FreeBoardSessionControl({
  timer,
  serverOffsetMs,
  disabled,
  voting,
  onStart,
  onPause,
  onResume,
  onExtend,
  onReset,
  onVoteToggle,
  decide,
  grouping,
  presentation,
  openRequest,
  now: getNow = systemNow,
}: FreeBoardSessionControlProps) {
  const t = useTranslations("app.freeBoardSession");
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  // 欄は札でなく、札を載せた右上の帯（.board-hud）の右端にそろえる。帯の途中からぶら下がって見えないように。
  // 帯の外（stories など）では札そのものにそろえる。
  const anchorRef = useRef<HTMLElement | null>(null);
  const setTrigger = useCallback((node: HTMLButtonElement | null) => {
    triggerRef.current = node;
    anchorRef.current = node?.closest<HTMLElement>(".board-hud") ?? node;
  }, []);
  const requestKey = openRequest?.key;
  useEffect(() => {
    if (requestKey === undefined) return;
    setOpen(true);
  }, [requestKey]);
  // 最後の操作がマウス・指か。マウスで開け閉めしたときは、中のボタンや元のボタンへ
  // フォーカスを移さない。移すと、キーボードを使っていないのに選ばれた枠が出る。
  const pointerRef = useRef(false);
  // 欄の外を押して閉じたか。そのときはフォーカスを札へ引き戻さない。
  const interactedOutsideRef = useRef(false);
  const [durationMs, setDurationMs] = useState(DEFAULT_DURATION_MS);
  const [investOn, setInvestOn] = useState(false);
  const [investBudget, setInvestBudget] = useState<FreeInvestmentBudget>(
    FREE_INVESTMENT_DEFAULT_BUDGET,
  );
  const investing = presentation?.investing ?? false;
  const [now, setNow] = useState(getNow);
  const counting = timer.status === "running";
  // 計っていない間の now は古い。描いた後に直すと、始めた直後の 1 コマに長い残り時間が出るので、描く前に直す。
  const [wasCounting, setWasCounting] = useState(counting);
  if (wasCounting !== counting) {
    setWasCounting(counting);
    setNow(getNow());
  }
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setNow(getNow()), 1000);
    return () => clearInterval(id);
  }, [counting, getNow]);

  // タイマーのどの操作が使われているかを数える（長さは分だけ。docs/operations/analytics.md）。
  const track = (action: "extend" | "pause" | "resume" | "reset") =>
    void captureAnalyticsEvent("free_board_timer", { action });
  const extend = () => {
    onExtend();
    track("extend");
  };
  const pause = () => {
    onPause();
    track("pause");
  };
  const resume = () => {
    onResume();
    track("resume");
  };
  const reset = () => {
    onReset();
    track("reset");
  };

  const display = getRoomTimerDisplay(timer, durationMs, now + serverOffsetMs);
  const choosing = timer.status === "idle" || display.ended;
  const clockStatus = display.ended ? "ended" : timer.status;
  const minutes = Math.round(durationMs / MINUTE_MS);
  // 足した長さが上限を超えるとサーバーが受け付けない（workers/room/timer.ts）。
  const canExtend =
    timer.status === "idle" ||
    timer.status === "ended" ||
    timer.durationMs + MINUTE_MS <= TIMER_MAX_DURATION_MS;
  const ended = display.ended && timer.status !== "idle";
  const paused = timer.status === "paused";
  const deciding = decide?.deciding ?? false;
  // 札に出す時刻。始める前は選んだ長さ、計っている間と止めている間は残り時間、時間切れはその旨。
  const chipTime = ended
    ? t("timeUp")
    : choosing
      ? `${String(minutes).padStart(2, "0")}:00`
      : display.label;
  // 読み上げの名前。札に見えている時刻（始める前の長さも）を必ず入れ、音声操作で見えている文字を言えば押せるようにする。
  const chipLabel = [
    t("label"),
    chipTime,
    paused ? t("paused") : null,
    voting ? t("voting") : null,
    deciding ? t("deciding") : null,
  ]
    .filter(Boolean)
    .join("、");

  const sections: Record<PanelSection, ReactNode> = {
    timer: (
      <section aria-label={t("timer")} className="flex flex-col gap-2">
        {/* 時刻を主役にした淡い面。長さの候補もこの面の上に置く。 */}
        <div className="flex flex-col gap-3 rounded-lg bg-secondary px-2 pt-4 pb-2">
          <span
            data-testid="free-board-session-panel-time"
            className={cn(
              "text-center text-5xl leading-none font-bold tabular-nums",
              ended && "text-destructive",
              paused && "text-muted-foreground",
            )}
          >
            {choosing
              ? `${String(minutes).padStart(2, "0")}:00`
              : display.label}
          </span>
          {choosing ? (
            <div className="flex items-center gap-1">
              {DURATION_CHOICES_MIN.map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  variant="ghost"
                  aria-pressed={choice === minutes}
                  className={choiceClass}
                  onClick={() => setDurationMs(choice * MINUTE_MS)}
                >
                  {t("minutes", { count: choice })}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
        {choosing ? (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              className={cn("h-10 px-3 text-sm", quietDisabled)}
              disabled={durationMs <= MINUTE_MS}
              onClick={() =>
                setDurationMs((value) => Math.max(MINUTE_MS, value - MINUTE_MS))
              }
            >
              {t("minusMinute")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn("h-10 px-3 text-sm", quietDisabled)}
              disabled={durationMs >= MAX_DURATION_MS}
              onClick={() =>
                setDurationMs((value) =>
                  Math.min(MAX_DURATION_MS, value + MINUTE_MS),
                )
              }
            >
              {t("plusMinute")}
            </Button>
            <Button
              data-primary=""
              type="button"
              className="ml-auto h-10 rounded-full px-4 font-bold"
              disabled={disabled}
              onClick={() => {
                onStart(durationMs);
                void captureAnalyticsEvent("free_board_timer", {
                  action: "start",
                  minutes: String(minutes),
                });
                // 閉じても残り時間は札に出る。
                setOpen(false);
              }}
            >
              <Play aria-hidden="true" />
              {t("start", { count: minutes })}
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              className={cn("h-10 px-3 text-sm", quietDisabled)}
              disabled={disabled || !canExtend}
              onClick={extend}
            >
              {t("plusMinute")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn("h-10 px-3 text-sm", quietDisabled)}
              disabled={disabled}
              onClick={reset}
            >
              <RotateCcw aria-hidden="true" />
              {t("reset")}
            </Button>
            {paused ? (
              <Button
                data-primary=""
                type="button"
                className="ml-auto h-10 rounded-full px-4 font-bold"
                disabled={disabled}
                onClick={resume}
              >
                <Play aria-hidden="true" />
                {t("resume")}
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className={cn("ml-auto h-10 rounded-full px-4", quietDisabled)}
                disabled={disabled}
                onClick={pause}
              >
                <Pause aria-hidden="true" />
                {t("pause")}
              </Button>
            )}
          </div>
        )}
      </section>
    ),
    present: presentation ? (
      <section aria-label={t("present")} className={sectionClass}>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            className={cn(rowClass, "min-w-0 flex-1")}
            disabled={disabled}
            onClick={() => {
              if (presentation.presenting) presentation.onStop();
              else
                presentation.onStart(
                  investOn && !voting ? investBudget : undefined,
                );
              // 順番と今の発表者は、右上の発表の欄に出る。
              setOpen(false);
            }}
          >
            <Presentation aria-hidden="true" />
            {presentation.presenting ? t("presentStop") : t("presentStart")}
          </Button>
          {presentation.presenting ? null : (
            <label className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 pr-2.5 text-xs text-muted-foreground has-disabled:cursor-not-allowed has-disabled:opacity-50">
              {t("investShort")}
              {/* 枠の線を持つチェックボックスでなく、塗りだけのスイッチにする。名前は省かずに読み上げる。 */}
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                aria-label={t("investOption")}
                checked={investOn && !voting}
                aria-checked={investOn && !voting}
                disabled={disabled || voting}
                onChange={(event) => setInvestOn(event.target.checked)}
              />
              <span
                aria-hidden="true"
                className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-background after:shadow-sm after:transition-transform peer-checked:after:translate-x-4 motion-reduce:transition-none motion-reduce:after:transition-none"
              />
            </label>
          )}
        </div>
        {presentation.presenting ? null : voting ? (
          <p className={noteClass}>{t("investBlockedByVote")}</p>
        ) : investOn ? (
          <fieldset className="flex items-center gap-1 px-1 pb-1">
            <legend className="sr-only">{t("investBudget")}</legend>
            <span
              aria-hidden="true"
              className="mr-1 pl-1.5 text-xs text-muted-foreground"
            >
              {t("investBudget")}
            </span>
            {FREE_INVESTMENT_BUDGETS.map((choice) => (
              <Button
                key={choice}
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={choice === investBudget}
                className="flex-1 tabular-nums aria-pressed:bg-secondary aria-pressed:font-bold aria-pressed:text-foreground"
                onClick={() => setInvestBudget(choice)}
              >
                {t("investBudgetChoice", { amount: String(choice) })}
              </Button>
            ))}
          </fieldset>
        ) : null}
      </section>
    ) : null,
    vote: (
      <section aria-label={t("vote")} className={sectionClass}>
        <Button
          type="button"
          variant="ghost"
          className={rowClass}
          data-testid="free-board-vote-toggle"
          // 投資の間は投票を始めない（ADR 0049）。投票を終えるのはいつでもできる。
          disabled={disabled || (investing && !voting)}
          onClick={() => {
            onVoteToggle();
            // 投票パレットとシールを見せるため閉じる。
            setOpen(false);
          }}
        >
          <Vote aria-hidden="true" />
          {voting ? t("voteEnd") : t("voteStart")}
        </Button>
        {investing && !voting ? (
          <p className={noteClass}>{t("voteBlockedByInvest")}</p>
        ) : null}
      </section>
    ),
    grouping: grouping ? (
      <section aria-label={t("grouping")} className={sectionClass}>
        <Button
          type="button"
          variant="ghost"
          className={rowClass}
          disabled={disabled || grouping.disabled}
          onClick={() => {
            grouping.onToggle();
            // 板の枠が出る・消えるのを見せるため閉じる。
            setOpen(false);
          }}
        >
          <Group aria-hidden="true" />
          {grouping.on ? t("groupingEnd") : t("groupingStart")}
        </Button>
        {grouping.on ? (
          <Button
            type="button"
            variant="ghost"
            className={rowClass}
            disabled={disabled || grouping.disabled}
            onClick={() => {
              grouping.onLockToggle();
              setOpen(false);
            }}
          >
            {grouping.locked ? (
              <LockOpen aria-hidden="true" />
            ) : (
              <Lock aria-hidden="true" />
            )}
            {grouping.locked ? t("groupingUnlock") : t("groupingLock")}
          </Button>
        ) : null}
      </section>
    ) : null,
    decide: decide ? (
      <section aria-label={t("decide")} className={sectionClass}>
        {decide.decisionContent !== null ? (
          <>
            <p className="flex items-start gap-2.5 px-2.5 py-2 text-sm">
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-state-decided-text"
              />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-state-decided-text">
                  {t("decided")}
                </span>
                <span className="line-clamp-2 break-words">
                  {decide.decisionContent}
                </span>
              </span>
            </p>
            {decide.onClear ? (
              <Button
                type="button"
                variant="ghost"
                className={rowClass}
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  decide.onClear?.();
                }}
              >
                <Undo2 aria-hidden="true" />
                {t("clearDecision")}
              </Button>
            ) : null}
          </>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className={rowClass}
            disabled={disabled || (!decide.deciding && !decide.canStart)}
            onClick={() => {
              decide.onToggle();
              // 板の付箋を押して決めるため閉じる。
              setOpen(false);
            }}
          >
            <Stamp aria-hidden="true" />
            {decide.deciding ? t("decideEnd") : t("decideStart")}
          </Button>
        )}
      </section>
    ) : null,
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* 札とは別の目印にする。PopoverTrigger を使うと、最初に札そのものが目印になり、帯へ移らない。 */}
      <PopoverAnchor virtualRef={anchorRef as RefObject<HTMLElement>} />
      <Hint label={t("label")}>
        <Button
          ref={setTrigger}
          type="button"
          variant="ghost"
          aria-label={chipLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-status={clockStatus}
          data-testid="free-board-session-trigger"
          className={cn(
            // 薄い主色の札。時計の絵と時刻で「タイマー」と分かるようにし、投票・決定も同じ欄から選ぶ。
            "h-10 shrink-0 gap-1.5 rounded-lg bg-primary-soft px-3 text-base font-bold tabular-nums text-primary-strong hover:bg-primary/15 hover:text-primary-strong aria-expanded:bg-primary/15 aria-expanded:text-primary-strong [&_svg:not([class*='size-'])]:size-[18px]",
            ended &&
              "bg-danger-soft text-danger-text hover:bg-danger-soft hover:text-danger-text aria-expanded:bg-danger-soft aria-expanded:text-danger-text",
          )}
          onPointerDown={() => {
            pointerRef.current = true;
          }}
          onKeyDown={() => {
            pointerRef.current = false;
          }}
          onClick={() => setOpen((current) => !current)}
        >
          {paused ? <Pause aria-hidden="true" /> : <Timer aria-hidden="true" />}
          <span aria-hidden="true">{chipTime}</span>
          {/* 投票中・決定中は、閉じていても札の中の絵で分かる。 */}
          {voting ? (
            <Vote aria-hidden="true" data-testid="free-board-chip-voting" />
          ) : null}
          {deciding ? (
            <Stamp aria-hidden="true" data-testid="free-board-chip-deciding" />
          ) : null}
        </Button>
      </Hint>
      <PopoverContent
        align="end"
        // 右上の帯と同じ 12px の余白まで寄せ、帯の右端とそろえる。
        collisionPadding={12}
        aria-labelledby={titleId}
        role="dialog"
        // 投票に入るときの持ち替えを、この欄が開いていることで止めない（room-board-view の isBusy）。
        data-free-board-session=""
        // 枠は付けず、影だけで浮かせる。
        className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 border-0 p-3"
        onPointerDown={() => {
          pointerRef.current = true;
        }}
        onKeyDown={() => {
          pointerRef.current = false;
        }}
        // 札を押したときは閉じず、札の押し下げで開け閉めする（外を押したとして閉じた直後に開き直さないように）。
        onInteractOutside={(event) => {
          if (
            event.target instanceof Node &&
            triggerRef.current?.contains(event.target)
          ) {
            event.preventDefault();
            return;
          }
          // 欄の外を押して閉じたときは、押した所（書く欄など）にフォーカスを残す。
          interactedOutsideRef.current = true;
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const content = event.currentTarget as HTMLElement | null;
          if (pointerRef.current) {
            // 欄そのものに置き、Esc で閉じられるようにする。ボタンには枠を出さない。
            content?.focus({ preventScroll: true });
            return;
          }
          // タイマーの主のボタン（「始める」「再開」）に合わせる。先頭の「1分」に枠が出て、選ばれているように見えないように。
          const first =
            content?.querySelector<HTMLElement>(
              "[data-primary]:not(:disabled)",
            ) ?? content?.querySelector<HTMLElement>("button:not(:disabled)");
          (first ?? content)?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // キーボードで閉じたときだけ札へ戻す。マウスのときは枠を出さない。
          const outside = interactedOutsideRef.current;
          interactedOutsideRef.current = false;
          if (!pointerRef.current && !outside) triggerRef.current?.focus();
        }}
      >
        <h2 id={titleId} className="sr-only">
          {t("label")}
        </h2>
        {sections.timer}
        {/* タイマーの下の行は、節が変わっても同じ間隔で並べる（区切りも見出しも置かない）。 */}
        <div className="flex flex-col gap-0.5">
          {ROW_SECTION_ORDER.map((section) => (
            <Fragment key={section}>{sections[section]}</Fragment>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
