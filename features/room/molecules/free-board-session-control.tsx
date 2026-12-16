"use client";

// フリーボードの右上の「タイマー・投票・決定」。絵だけのボタンを 1 つのまとまりに並べ、どれを押しても同じ欄が開き、
// 押した道具の節を先頭に出す。発表・グループ分けとこれから足す道具は、絵を増やさず欄の中の節として足す。
// 5 分のタイマーも投票も、開いて 1 回押せば始まる（2 クリック）。閉じても、残り時間はタイマーの絵の横に、投票中・決定中は絵の塗りに出る。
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
  Undo2,
  Vote,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Fragment,
  type ReactNode,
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
import { TimerClockFace } from "./timer-clock-face";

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
  /** 外（キャラが差し出す道具）から欄を開く頼み。key が変わるたびに、その道具の節を先頭にして開く。 */
  openRequest?: { tool: FreeBoardTool; key: number } | null;
  now?: () => number;
};

const systemNow = () => Date.now();

/** 右上のまとまりに絵で並べる道具。どれを押しても同じ欄が開き、押した道具の節を先頭に出す。 */
export type FreeBoardTool = "timer" | "vote" | "decide";
// 欄の中の節。道具の絵のない節（発表・グループ分け）も、ここに足すと欄に並ぶ。
type PanelSection = FreeBoardTool | "present" | "grouping";
const SECTION_ORDER: readonly PanelSection[] = [
  "timer",
  "present",
  "vote",
  "grouping",
  "decide",
];

// 欄の線を減らす（2026-12-12 のオーナーの指摘）。節は区切り線でなく余白と小さな見出しで分け、
// ボタンは枠を付けず薄い面にする。主役（タイマーの「始める」「再開」）だけ主色で強くし、投資のスイッチのオンも主色を使わず文字の色で塗る。
// 押せない間も破線の枠は付けず、面ごと薄くして示す。
const quietDisabled =
  "disabled:border-transparent disabled:border-solid disabled:bg-secondary disabled:text-secondary-foreground disabled:opacity-50";
const sectionClass = "flex flex-col gap-2";
const headingClass = "text-xs font-semibold text-muted-foreground";
const choiceClass =
  "flex-1 tabular-nums aria-pressed:bg-secondary aria-pressed:font-bold aria-pressed:text-foreground";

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
  // 開いている間は、開いた道具（先頭に出す節）を持つ。閉じている間は null。
  const [openTool, setOpenTool] = useState<FreeBoardTool | null>(null);
  const open = openTool !== null;
  const setOpen = (next: boolean) => {
    if (!next) setOpenTool(null);
  };
  const groupRef = useRef<HTMLFieldSetElement>(null);
  const requestKey = openRequest?.key;
  const requestTool = openRequest?.tool;
  useEffect(() => {
    if (requestKey === undefined || requestTool === undefined) return;
    setOpenTool(requestTool);
  }, [requestKey, requestTool]);
  // 閉じた後にキーボードのフォーカスを戻す絵。
  const closingTool = useRef<FreeBoardTool | null>(null);
  if (openTool !== null) closingTool.current = openTool;
  // 最後の操作がマウス・指か。マウスで開け閉めしたときは、中のボタンや元のボタンへ
  // フォーカスを移さない。移すと、キーボードを使っていないのに選ばれた枠が出る。
  const pointerRef = useRef(false);
  const [durationMs, setDurationMs] = useState(DEFAULT_DURATION_MS);
  const [investOn, setInvestOn] = useState(false);
  const [investBudget, setInvestBudget] = useState<FreeInvestmentBudget>(
    FREE_INVESTMENT_DEFAULT_BUDGET,
  );
  const investing = presentation?.investing ?? false;
  const [now, setNow] = useState(getNow);
  const counting = timer.status === "running";
  useEffect(() => {
    if (!counting) return;
    setNow(getNow());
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
  const triggerTime =
    timer.status === "running" || timer.status === "paused"
      ? display.label
      : display.ended && timer.status !== "idle"
        ? t("timeUp")
        : null;

  const toolButtons: {
    tool: FreeBoardTool;
    label: string;
    active: boolean;
    icon: ReactNode;
    extra?: ReactNode;
  }[] = [
    {
      tool: "timer",
      label: [t("timer"), triggerTime].filter(Boolean).join("、"),
      active: false,
      icon: (
        <TimerClockFace
          testIdPrefix="free-board-session-clock"
          size="sm"
          framed
          status={clockStatus}
          restartable
          elapsedDegrees={display.elapsedDegrees}
          color={display.color}
        />
      ),
      // 計っている間と時間切れは、閉じていても絵の横に残り時間を出す。
      extra: triggerTime ? <span aria-hidden="true">{triggerTime}</span> : null,
    },
    {
      tool: "vote",
      label: [t("vote"), voting ? t("voting") : null]
        .filter(Boolean)
        .join("、"),
      active: voting,
      icon: <Vote aria-hidden="true" />,
    },
    ...(decide
      ? [
          {
            tool: "decide" as const,
            label: [t("decide"), decide.deciding ? t("deciding") : null]
              .filter(Boolean)
              .join("、"),
            active: decide.deciding,
            icon: <Stamp aria-hidden="true" />,
          },
        ]
      : []),
  ];
  const sections: Record<PanelSection, ReactNode> = {
    timer: (
      <section aria-label={t("timer")} className="flex flex-col gap-3">
        <span className={headingClass}>{t("timer")}</span>
        <div className="flex items-center gap-3">
          <TimerClockFace
            testIdPrefix="free-board-session-panel-clock"
            size="lg"
            framed
            status={clockStatus}
            restartable
            elapsedDegrees={display.elapsedDegrees}
            color={display.color}
          />
          <span
            className={cn(
              "text-2xl font-bold tabular-nums",
              display.ended && timer.status !== "idle" && "text-destructive",
            )}
          >
            {choosing
              ? `${String(minutes).padStart(2, "0")}:00`
              : display.label}
          </span>
        </div>
        {choosing ? (
          <>
            <div className="flex items-center gap-1">
              {DURATION_CHOICES_MIN.map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-pressed={choice === minutes}
                  className={choiceClass}
                  onClick={() => setDurationMs(choice * MINUTE_MS)}
                >
                  {t("minutes", { count: choice })}
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={quietDisabled}
                disabled={durationMs <= MINUTE_MS}
                onClick={() =>
                  setDurationMs((value) =>
                    Math.max(MINUTE_MS, value - MINUTE_MS),
                  )
                }
              >
                {t("minusMinute")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={quietDisabled}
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
                className={cn("ml-auto", quietDisabled)}
                disabled={disabled}
                onClick={() => {
                  onStart(durationMs);
                  void captureAnalyticsEvent("free_board_timer", {
                    action: "start",
                    minutes: String(minutes),
                  });
                  // 閉じても残り時間はボタンに出る。
                  setOpen(false);
                }}
              >
                <Play aria-hidden="true" />
                {t("start", { count: minutes })}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={quietDisabled}
              disabled={disabled || !canExtend}
              onClick={extend}
            >
              {t("plusMinute")}
            </Button>
            {timer.status === "paused" ? (
              <Button
                type="button"
                size="sm"
                className={quietDisabled}
                disabled={disabled}
                onClick={resume}
              >
                <Play aria-hidden="true" />
                {t("resume")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={quietDisabled}
                disabled={disabled}
                onClick={pause}
              >
                <Pause aria-hidden="true" />
                {t("pause")}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={cn("ml-auto", quietDisabled)}
              disabled={disabled}
              onClick={reset}
            >
              <RotateCcw aria-hidden="true" />
              {t("reset")}
            </Button>
          </div>
        )}
      </section>
    ),
    present: presentation ? (
      <section aria-label={t("present")} className={sectionClass}>
        <span className={headingClass}>{t("present")}</span>
        {presentation.presenting ? null : (
          <>
            <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm has-disabled:cursor-not-allowed has-disabled:text-muted-foreground">
              {t("investOption")}
              {/* 枠の線を持つチェックボックスでなく、塗りだけのスイッチにする。 */}
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={investOn && !voting}
                aria-checked={investOn && !voting}
                disabled={disabled || voting}
                onChange={(event) => setInvestOn(event.target.checked)}
              />
              <span
                aria-hidden="true"
                className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 peer-disabled:opacity-50 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-background after:shadow-sm after:transition-transform peer-checked:after:translate-x-4 motion-reduce:transition-none motion-reduce:after:transition-none"
              />
            </label>
            {voting ? (
              <p className="text-xs text-muted-foreground">
                {t("investBlockedByVote")}
              </p>
            ) : investOn ? (
              <fieldset className="flex items-center gap-1">
                <legend className="sr-only">{t("investBudget")}</legend>
                <span
                  aria-hidden="true"
                  className="mr-1 text-xs text-muted-foreground"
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
                    className={choiceClass}
                    onClick={() => setInvestBudget(choice)}
                  >
                    {t("investBudgetChoice", { amount: String(choice) })}
                  </Button>
                ))}
              </fieldset>
            ) : null}
          </>
        )}
        <Button
          type="button"
          variant="secondary"
          className={quietDisabled}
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
      </section>
    ) : null,
    vote: (
      <section aria-label={t("vote")} className={sectionClass}>
        <span className={headingClass}>{t("vote")}</span>
        <Button
          type="button"
          // 目立つ青は上のタイマーの「始める」に譲る。
          variant="secondary"
          className={quietDisabled}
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
          <p className="text-xs text-muted-foreground">
            {t("voteBlockedByInvest")}
          </p>
        ) : null}
      </section>
    ),
    grouping: grouping ? (
      <section aria-label={t("grouping")} className={sectionClass}>
        <span className={headingClass}>{t("grouping")}</span>
        <Button
          type="button"
          variant="secondary"
          className={quietDisabled}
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
            variant="secondary"
            className={quietDisabled}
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
        <span className={headingClass}>{t("decide")}</span>
        {decide.decisionContent !== null ? (
          <>
            <p className="flex items-start gap-1.5 text-sm">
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
                variant="secondary"
                className={quietDisabled}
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
            variant="secondary"
            className={quietDisabled}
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
  // 押した道具の節を先頭に出し、残りはいつもの順に並べる。
  const orderedSections = openTool
    ? [openTool, ...SECTION_ORDER.filter((section) => section !== openTool)]
    : SECTION_ORDER;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        {/* 絵だけの道具を 1 つのまとまりにする。地は塗らず（灰色だと浮く）、名前はヒントと読み上げで出す。 */}
        <fieldset
          ref={groupRef}
          aria-label={t("label")}
          className="m-0 flex h-10 min-w-0 shrink-0 items-center gap-0.5 border-0 p-0"
          data-testid="free-board-session-trigger"
        >
          {toolButtons.map(({ tool, label, active, icon, extra }) => (
            <Hint key={tool} label={label}>
              <Button
                type="button"
                variant="ghost"
                className={cn(
                  "h-10 min-w-10 shrink-0 gap-1.5 px-2 text-sm tabular-nums",
                  // スマホ縦は上の操作を 1 行に収めるため、タイマーの絵だけを出す（欄は同じで、投票・決定も中にある）。
                  // 投票中・決定中の絵は、今の様子を示すので出したままにする。
                  tool !== "timer" && !active && "max-[639px]:hidden",
                  openTool === tool && "bg-secondary",
                  active &&
                    "bg-primary-soft text-primary-strong hover:bg-primary-soft",
                )}
                onPointerDown={() => {
                  pointerRef.current = true;
                }}
                onKeyDown={() => {
                  pointerRef.current = false;
                }}
                onClick={() =>
                  setOpenTool((current) => (current === tool ? null : tool))
                }
                aria-label={label}
                aria-haspopup="dialog"
                aria-expanded={openTool === tool}
                data-testid={`free-board-tool-${tool}`}
              >
                {icon}
                {extra}
              </Button>
            </Hint>
          ))}
        </fieldset>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-labelledby={titleId}
        role="dialog"
        // 投票に入るときの持ち替えを、この欄が開いていることで止めない（room-board-view の changeTool）。
        data-free-board-session=""
        // 枠は付けず、影だけで浮かせる。
        className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-5 border-0 p-4"
        onPointerDown={() => {
          pointerRef.current = true;
        }}
        onKeyDown={() => {
          pointerRef.current = false;
        }}
        // まとまりの中の別の絵を押したときは閉じず、その絵の押し下げで節を入れ替える。
        onInteractOutside={(event) => {
          if (
            event.target instanceof Node &&
            groupRef.current?.contains(event.target)
          )
            event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const content = event.currentTarget as HTMLElement | null;
          if (pointerRef.current) {
            // 欄そのものに置き、Esc で閉じられるようにする。ボタンには枠を出さない。
            content?.focus({ preventScroll: true });
            return;
          }
          // 先頭の節（押した道具）の主のボタン（タイマーなら「始める」）に合わせる。
          // 先頭の「1分」に枠が出て、選ばれているように見えないように。
          const section = content?.querySelector<HTMLElement>("section");
          const first =
            section?.querySelector<HTMLElement>(
              "[data-primary]:not(:disabled)",
            ) ?? section?.querySelector<HTMLElement>("button:not(:disabled)");
          (first ?? content)?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // キーボードで閉じたときは、開いた絵へ戻す。
          if (pointerRef.current || !closingTool.current) return;
          groupRef.current
            ?.querySelector<HTMLElement>(
              `[data-testid="free-board-tool-${closingTool.current}"]`,
            )
            ?.focus();
        }}
      >
        <h2 id={titleId} className="sr-only">
          {t("label")}
        </h2>
        {orderedSections.map((section) => (
          <Fragment key={section}>{sections[section]}</Fragment>
        ))}
      </PopoverContent>
    </Popover>
  );
}
