import { useLocale, useTranslations } from "next-intl";
import { useContext, useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DOT_VOTE_LIMITS, type DotVoteKind } from "@/contracts/room-protocol";
import { cn } from "@/lib/utils";
import {
  type DotVoteFeedback,
  type DotVotePhase,
  type DotVoteRemaining,
  dotVoteGuidance,
  dotVoteLabels,
  dotVoteRemainingLabel,
} from "../logic/dot-vote";
import { DotVoteAutoHoldContext } from "./dot-vote-auto-hold-context";
import { DotVoteStickerImage } from "./dot-vote-sticker";

type DotVotePaletteViewProps = {
  // シールの名前はフェーズで変わる（課題・問いは「いいね」、アイデアは「需要ありそう」）。
  phase: DotVotePhase;
  voteRemaining: DotVoteRemaining;
  pendingOperationCount: number;
  feedback: DotVoteFeedback | null;
  disabled: boolean;
  interactionBlocked?: boolean;
  selectedKind: DotVoteKind | null;
  isReturnDropTarget: boolean;
  onStickerSelect: (
    kind: DotVoteKind,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => void;
  onStickerDragStart: (
    kind: DotVoteKind,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => void;
  // 使い切った種類のタイルを押すと、その種類の自分の最新の1票を取り消す。
  onWithdrawOne: (kind: DotVoteKind) => void;
};

const DOT_VOTE_KINDS: readonly DotVoteKind[] = ["subjective", "objective"];

// ふだんは面も枠も付けず、ホバーで種類の色を薄く敷く。
const DOT_VOTE_BUTTON_TONE = {
  subjective: "hover:bg-vote-subjective-soft/45 hover:text-foreground",
  objective: "hover:bg-vote-objective-soft/45 hover:text-foreground",
} satisfies Record<DotVoteKind, string>;

// 接続待ち・確認待ち・使い切りは灰色と破線にする。使い切りは1票戻すために押せる。
const DOT_VOTE_UNAVAILABLE_TONE =
  "border-dashed border-line-strong text-muted-foreground hover:bg-muted hover:text-muted-foreground focus-visible:border-line-strong";

// 選択中は種類の色の薄い面で示す。ホバーが重なっても薄めない。
const DOT_VOTE_SELECTED_TONE = {
  subjective:
    "bg-vote-subjective-soft text-vote-subjective-text hover:bg-vote-subjective-soft hover:text-vote-subjective-text",
  objective:
    "bg-vote-objective-soft text-vote-objective-text hover:bg-vote-objective-soft hover:text-vote-objective-text",
} satisfies Record<DotVoteKind, string>;

// 種類のタグ（主観・客観）の訳語。
const DOT_VOTE_TAG_MESSAGE = {
  subjective: "labelSubjective",
  objective: "labelObjective",
} as const satisfies Record<DotVoteKind, string>;

const DOT_VOTE_TAG_TONE = {
  subjective: "text-vote-subjective-text",
  objective: "text-vote-objective-text",
} satisfies Record<DotVoteKind, string>;

// 残票の点はシールと同じ形にする。残っている票は塗り、使った票は中抜きの枠。
const DOT_VOTE_PIP_TONE = {
  subjective: {
    shape: "rounded-full",
    line: "border-vote-subjective",
    fill: "bg-vote-subjective",
  },
  objective: {
    shape: "rounded-[3px]",
    line: "border-vote-objective",
    fill: "bg-vote-objective",
  },
} satisfies Record<DotVoteKind, { shape: string; line: string; fill: string }>;

function DotVoteRemainingPips({
  kind,
  remaining,
  muted,
  isUnsettled,
}: {
  kind: DotVoteKind;
  remaining: number;
  muted: boolean;
  // 残票が確定しない間は、点の幅を空けたままスピナーを出す（帯の幅を変えない）。
  isUnsettled: boolean;
}) {
  const tone = DOT_VOTE_PIP_TONE[kind];
  return (
    <span
      aria-hidden="true"
      className="relative flex h-4 items-center gap-1 sm:ml-2 sm:gap-1.5"
    >
      {Array.from({ length: DOT_VOTE_LIMITS[kind] }, (_, index) => index).map(
        (index) => {
          if (isUnsettled)
            return <span key={`${kind}-pip-${index}`} className="size-3" />;
          const isRemaining = index < remaining;
          return (
            <span
              key={`${kind}-pip-${index}`}
              data-testid={`dot-vote-remaining-pip-${kind}`}
              data-state={isRemaining ? "remaining" : "used"}
              className={`size-3 border-2 ${tone.shape} ${
                muted ? "border-muted-foreground" : tone.line
              } ${
                isRemaining
                  ? muted
                    ? "bg-muted-foreground"
                    : tone.fill
                  : "bg-transparent"
              }`}
            />
          );
        },
      )}
      {isUnsettled ? (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      ) : null}
    </span>
  );
}

export function DotVotePaletteView({
  phase,
  voteRemaining,
  pendingOperationCount,
  feedback,
  disabled,
  interactionBlocked = false,
  selectedKind,
  isReturnDropTarget,
  onStickerSelect,
  onStickerDragStart,
  onWithdrawOne,
}: DotVotePaletteViewProps) {
  const locale = useLocale() === "en" ? "en" : "ja";
  const t = useTranslations("app.boardVote");
  const paletteId = useId();
  // 1 人で見るデモでは、付箋を押すだけで票が入るよう、イチオシを持った状態から始める。
  const autoHold = useContext(DotVoteAutoHoldContext);
  const autoHeldRef = useRef(false);
  const firstStickerRef = useRef<HTMLButtonElement>(null);
  const canAutoHold =
    autoHold &&
    !disabled &&
    !interactionBlocked &&
    voteRemaining.subjective > 0;
  useEffect(() => {
    if (!canAutoHold || autoHeldRef.current) return;
    autoHeldRef.current = true;
    if (selectedKind === null) firstStickerRef.current?.click();
  }, [canAutoHold, selectedKind]);
  const activeSelectedKind =
    selectedKind !== null &&
    voteRemaining[selectedKind] > 0 &&
    !disabled &&
    !interactionBlocked
      ? selectedKind
      : null;
  const failureMessage = feedback?.state === "failed" ? feedback.message : null;

  return (
    <section
      aria-label={t("palette")}
      aria-describedby={`${paletteId}-help`}
      data-vote-palette="true"
      data-return-drop-target={isReturnDropTarget ? "true" : undefined}
      className={`pointer-events-auto relative w-fit max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5 shadow-tool ${
        isReturnDropTarget
          ? "bg-primary/5 ring-2 ring-primary/40 ring-offset-2 ring-offset-background"
          : "bg-background"
      }`}
    >
      <div id={`${paletteId}-help`} className="sr-only">
        <p className="sr-only">{dotVoteGuidance(phase, locale).target}</p>
        <p className="sr-only">{dotVoteGuidance(phase, locale).withdrawal}</p>
        <p className="sr-only">{t("withdrawal")}</p>
      </div>
      <fieldset className="grid min-w-0 grid-cols-[auto_auto] gap-1.5 sm:grid-cols-2">
        <legend className="sr-only">{t("kinds")}</legend>
        {DOT_VOTE_KINDS.map((kind) => {
          const isEmpty = voteRemaining[kind] <= 0;
          const isWaiting = isEmpty && (pendingOperationCount > 0 || disabled);
          const isExhausted = isEmpty && !isWaiting;
          const isSelected = activeSelectedKind === kind;
          const canWithdrawOne =
            isExhausted && !disabled && !interactionBlocked;
          const canPlace =
            !disabled && !interactionBlocked && voteRemaining[kind] > 0;
          // 残票が確定しない間は、票数の代わりにスピナーを出す。
          const showsSpinner = isWaiting || disabled;
          // 状態は形（輪郭・破線・灰色・スピナー）で示し、文言は読み上げだけに残す。
          const stateLabel = disabled
            ? t("connecting")
            : isWaiting
              ? t("pending")
              : isExhausted
                ? t("used")
                : isSelected
                  ? t("selected")
                  : t("place");
          return (
            <Button
              key={kind}
              ref={kind === "subjective" ? firstStickerRef : undefined}
              type="button"
              aria-label={dotVoteRemainingLabel(
                kind,
                voteRemaining[kind],
                phase,
                t(DOT_VOTE_TAG_MESSAGE[kind]),
                locale,
              )}
              aria-pressed={isSelected}
              aria-describedby={
                canWithdrawOne
                  ? `${paletteId}-${kind}-state ${paletteId}-${kind}-withdraw`
                  : `${paletteId}-${kind}-state`
              }
              disabled={!canPlace && !canWithdrawOne}
              variant="ghost"
              className={cn(
                "h-auto min-w-0 touch-none cursor-grab justify-start gap-1.5 rounded-[10px] border-[1.5px] py-1.5 pr-2 pl-1.5 active:cursor-grabbing sm:gap-2.5 sm:pr-3.5 sm:pl-2",
                // 枠の無い押せる面なので、フォーカスは外側の不透明な主色の線で示す。
                "focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary focus-visible:outline-solid",
                DOT_VOTE_BUTTON_TONE[kind],
                isSelected && DOT_VOTE_SELECTED_TONE[kind],
                (isEmpty || disabled) && DOT_VOTE_UNAVAILABLE_TONE,
                isExhausted && "cursor-pointer active:cursor-pointer",
              )}
              onClick={(event) => {
                if (canWithdrawOne) {
                  onWithdrawOne(kind);
                  return;
                }
                if (!canPlace) return;
                onStickerSelect(kind, event);
              }}
              onPointerDown={(event) => {
                if (!canPlace) return;
                onStickerDragStart(kind, event);
              }}
            >
              <span
                className={
                  isEmpty || disabled ? "opacity-45 grayscale" : undefined
                }
              >
                <DotVoteStickerImage kind={kind} size="palette" />
              </span>
              <span
                className={cn(
                  "flex items-center gap-1.5 sm:gap-2.5",
                  // 英語は種類も名前も長いので、スマホでは残票を名前の下に置く。
                  locale === "en" &&
                    "max-sm:flex-col max-sm:items-start max-sm:gap-0",
                )}
              >
                <span className="grid text-left">
                  <span
                    className={cn(
                      "text-xs leading-4 font-bold",
                      !isEmpty && !disabled && DOT_VOTE_TAG_TONE[kind],
                    )}
                  >
                    {t(DOT_VOTE_TAG_MESSAGE[kind])}
                  </span>
                  {/* 種類とシール名を読み上げ名と同じく空白で区切る。grid の中なので見た目は変わらない。 */}{" "}
                  <span
                    data-slot="vote-kind-name"
                    className="text-sm leading-5 font-bold sm:text-base sm:leading-5"
                  >
                    {dotVoteLabels(phase, locale)[kind]}
                  </span>
                </span>
                <DotVoteRemainingPips
                  kind={kind}
                  remaining={voteRemaining[kind]}
                  muted={isEmpty}
                  isUnsettled={showsSpinner}
                />
              </span>
              {/* 状態と取り消しの文は hidden にして aria-describedby だけで読ませる。
                    sr-only にすると、見えている文字に読み上げ名に無い文が混ざり（WCAG 2.5.3）、
                    閲覧モードでは説明と本文で二度読まれる。 */}
              <span id={`${paletteId}-${kind}-state`} hidden>
                {stateLabel}
              </span>
              {canWithdrawOne ? (
                <span id={`${paletteId}-${kind}-withdraw`} hidden>
                  {t("withdraw")}
                </span>
              ) : null}
            </Button>
          );
        })}
      </fieldset>
      {/* 失敗だけを表示する。空でも読み上げ領域は残し、失敗を確実に読み上げる。 */}
      <p
        // 失敗の文は段の高さを変えないよう、段の上に浮かべる。
        className={
          failureMessage === null
            ? "sr-only"
            : "pointer-events-none absolute inset-x-0 bottom-full mb-2 rounded-lg bg-background px-3 py-2 text-xs leading-snug text-foreground shadow-tool"
        }
        role="status"
        aria-live="polite"
      >
        {failureMessage}
      </p>
    </section>
  );
}
