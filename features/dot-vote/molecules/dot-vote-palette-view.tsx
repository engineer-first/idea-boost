import { useLocale, useTranslations } from "next-intl";
import { Fragment, useId } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DOT_VOTE_LIMITS, type DotVoteKind } from "@/contracts/room-protocol";
import {
  type DotVoteFeedback,
  type DotVotePhase,
  type DotVoteRemaining,
  dotVoteGuidance,
  dotVoteLabels,
  dotVoteRemainingLabel,
} from "../logic/dot-vote";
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

// 枠は種類の色で常に示し、押せる面であることと種類の違いを伝える。
const DOT_VOTE_BUTTON_TONE = {
  subjective:
    "border-vote-subjective bg-white text-foreground hover:bg-vote-subjective-soft/40 hover:text-foreground focus-visible:border-vote-subjective focus-visible:ring-vote-subjective/50 active:bg-vote-subjective-soft disabled:opacity-100",
  objective:
    "border-vote-objective bg-white text-foreground hover:bg-vote-objective-soft/40 hover:text-foreground focus-visible:border-vote-objective focus-visible:ring-vote-objective/50 active:bg-vote-objective-soft disabled:opacity-100",
} satisfies Record<DotVoteKind, string>;

// 接続待ち・確認待ち・使い切りは灰色にする。使い切りは1票戻すために押せる。
const DOT_VOTE_UNAVAILABLE_TONE =
  "border-line-strong bg-muted text-muted-foreground hover:bg-muted hover:text-muted-foreground focus-visible:border-line-strong focus-visible:ring-ring/50 active:bg-muted";

// 選択中は種類の色の薄い面で示す。
const DOT_VOTE_SELECTED_TONE = {
  subjective:
    "border-vote-subjective bg-vote-subjective-soft text-vote-subjective-text hover:bg-vote-subjective-soft hover:text-vote-subjective-text",
  objective:
    "border-vote-objective bg-vote-objective-soft text-vote-objective-text hover:bg-vote-objective-soft hover:text-vote-objective-text",
} satisfies Record<DotVoteKind, string>;

// 種類のタグ（主観・客観）の訳語。英語は長く絵にかかるため、英語のタイルは上の余白を広げる。
const DOT_VOTE_TAG_MESSAGE = {
  subjective: "labelSubjective",
  objective: "labelObjective",
} as const satisfies Record<DotVoteKind, string>;

const DOT_VOTE_TAG_TONE = {
  subjective: "bg-vote-subjective",
  objective: "bg-vote-objective",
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
}: {
  kind: DotVoteKind;
  remaining: number;
  muted: boolean;
}) {
  const tone = DOT_VOTE_PIP_TONE[kind];
  return (
    <span aria-hidden="true" className="flex h-4 items-center gap-1.5">
      {Array.from({ length: DOT_VOTE_LIMITS[kind] }, (_, index) => index).map(
        (index) => {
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
      className={`pointer-events-auto relative flex w-[26rem] max-w-[calc(100vw-1.5rem)] flex-col gap-2 rounded-xl border border-border p-2 shadow-tool ${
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
      <fieldset className="grid w-full min-w-0 grid-cols-2 gap-2">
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
          // 状態と取り消しの読み上げ文はボタンの外に置き、aria-describedby で結ぶ。
          // ボタンの中に置くと、見えている文字に読み上げ名に無い文が混ざる（WCAG 2.5.3）。
          return (
            <Fragment key={kind}>
              <Button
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
                size="sm"
                variant="outline"
                className={`relative h-auto min-w-0 touch-none cursor-grab select-none flex-col items-center gap-1.5 whitespace-normal rounded-xl border-2 px-2 pt-3.5 pb-3 [&:lang(en)]:pt-8 active:cursor-grabbing disabled:cursor-not-allowed ${isExhausted ? "cursor-pointer border-dashed active:cursor-pointer" : ""} ${DOT_VOTE_BUTTON_TONE[kind]} ${isEmpty || disabled ? DOT_VOTE_UNAVAILABLE_TONE : ""} ${
                  isSelected ? DOT_VOTE_SELECTED_TONE[kind] : ""
                }`}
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
                  className={`absolute top-1.5 left-1.5 rounded-md px-1.5 py-1 text-xs leading-none font-bold text-white ${
                    isEmpty || disabled
                      ? "bg-muted-foreground"
                      : DOT_VOTE_TAG_TONE[kind]
                  }`}
                >
                  {t(DOT_VOTE_TAG_MESSAGE[kind])}
                </span>
                {/* 種類とシール名を読み上げ名と同じく空白で区切る。flex の中なので見た目は変わらない。 */}{" "}
                <span
                  className={
                    isEmpty || disabled ? "opacity-45 grayscale" : undefined
                  }
                >
                  <DotVoteStickerImage kind={kind} size="palette" />
                </span>
                <span className="text-center text-sm leading-snug font-bold">
                  {dotVoteLabels(phase, locale)[kind]}
                </span>
                {showsSpinner ? (
                  <span aria-hidden="true" className="flex h-4 items-center">
                    <Spinner />
                  </span>
                ) : (
                  <DotVoteRemainingPips
                    kind={kind}
                    remaining={voteRemaining[kind]}
                    muted={isEmpty}
                  />
                )}
              </Button>
              <span id={`${paletteId}-${kind}-state`} className="sr-only">
                {stateLabel}
              </span>
              {canWithdrawOne ? (
                <span id={`${paletteId}-${kind}-withdraw`} className="sr-only">
                  {t("withdraw")}
                </span>
              ) : null}
            </Fragment>
          );
        })}
      </fieldset>
      {/* 失敗だけを表示する。空でも読み上げ領域は残し、失敗を確実に読み上げる。 */}
      <p
        // 失敗の文は段の高さを変えないよう、段の上に浮かべる。
        className={
          failureMessage === null
            ? "sr-only"
            : "pointer-events-none absolute inset-x-0 bottom-full mb-2 rounded-lg border border-border bg-background px-3 py-2 text-xs leading-snug text-foreground shadow-tool"
        }
        role="status"
        aria-live="polite"
      >
        {failureMessage}
      </p>
    </section>
  );
}
