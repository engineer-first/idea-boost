import { Star, Users } from "lucide-react";
import { useLocale } from "next-intl";
import type { ReactElement, PointerEvent as ReactPointerEvent } from "react";
import { useRef } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DRAG_THRESHOLD_PX } from "@/contracts/board";
import type { DotVoteKind } from "@/contracts/room-protocol";
import {
  type DotVotePhase,
  dotVoteStickerName,
  dotVoteStickerTooltip,
} from "../logic/dot-vote";

export type DotVoteStickerState =
  | "preview"
  | "pending"
  | "confirmed"
  | "result";

type DotVoteStickerProps = {
  kind: DotVoteKind;
  // シールの名前はフェーズで変わる（課題・問いは「いいね」、アイデアは「需要ありそう」）。
  phase: DotVotePhase;
  count: number;
  /** 結果の票のうち、参加者がつないだ AI の席の票の数（ADR 0055）。白抜きの AI の印で描く。 */
  aiCount?: number;
  state: DotVoteStickerState;
  onRemove?: () => void;
  onDragStart?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
};

// 2種類とも薄い面に種類の色の枠と線のアイコンで描き、形（丸と角丸四角）と色で見分ける。
const DOT_VOTE_ICON = {
  subjective: Star,
  objective: Users,
} satisfies Record<DotVoteKind, typeof Star>;

const DOT_VOTE_TONE = {
  subjective:
    "rounded-full border-vote-subjective bg-vote-subjective-soft text-vote-subjective",
  objective:
    "rounded-md border-vote-objective bg-vote-objective-soft text-vote-objective",
} satisfies Record<DotVoteKind, string>;

const DOT_VOTE_COUNT_TONE = {
  subjective: "border-vote-subjective/35 text-vote-subjective-text",
  objective: "border-vote-objective/35 text-vote-objective-text",
} satisfies Record<DotVoteKind, string>;

const DOT_VOTE_SHAPE = {
  subjective: "rounded-full",
  objective: "rounded-md",
} satisfies Record<DotVoteKind, string>;

type DotVoteStickerImageSize = "default" | "palette" | "result";

const DOT_VOTE_IMAGE_SIZE = {
  default: "size-7",
  palette: "size-10",
  result: "size-[22px]",
} satisfies Record<DotVoteStickerImageSize, string>;

const DOT_VOTE_ICON_SIZE = {
  default: "size-4",
  palette: "size-5",
  result: "size-3.5",
} satisfies Record<DotVoteStickerImageSize, string>;

function stickerLabel(
  kind: DotVoteKind,
  phase: DotVotePhase,
  count: number,
  locale: "ja" | "en",
  aiCount = 0,
): string {
  const base =
    locale === "en"
      ? `${dotVoteStickerName(kind, phase, locale)} · ${count} ${count === 1 ? "vote" : "votes"}`
      : `${dotVoteStickerName(kind, phase, locale)} ${count}票`;
  if (aiCount <= 0) return base;
  return locale === "en"
    ? `${base} (AI ${aiCount})`
    : `${base}（うち AI ${aiCount}票）`;
}

// AI の席の票は、種類によらず白抜きの丸に AI の席の水色の線で描く（DESIGN.md の ai-seat）。
// 種類は並ぶ位置（イチオシ！が左）とアイコンで分かる。
const DOT_VOTE_AI_TONE =
  "rounded-full border-ai-seat bg-background text-ai-seat";

// 取り消しは常に1票ずつ。2票以上貼ったときだけ、何票のうちの1票かを添える。
function removeLabel(
  kind: DotVoteKind,
  phase: DotVotePhase,
  count: number,
  locale: "ja" | "en",
): string {
  const name = dotVoteStickerName(kind, phase, locale);
  if (locale === "en")
    return count > 1
      ? `Withdraw one of ${count} ${name} votes`
      : `Withdraw ${name}`;
  return count > 1
    ? `${name} ${count}票のうち1票を取り消す`
    : `${name}を取り消す`;
}

function displayCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

export function DotVoteStickerImage({
  kind,
  size = "default",
  ai = false,
}: {
  kind: DotVoteKind;
  size?: DotVoteStickerImageSize;
  ai?: boolean;
}) {
  const Icon = DOT_VOTE_ICON[kind];
  return (
    <span
      aria-hidden="true"
      data-testid={`dot-vote-sticker-image-${kind}`}
      data-ai={ai || undefined}
      className={`flex shrink-0 items-center justify-center border-2 ${
        DOT_VOTE_IMAGE_SIZE[size]
      } ${ai ? DOT_VOTE_AI_TONE : DOT_VOTE_TONE[kind]}`}
    >
      <Icon
        data-testid={`dot-vote-sticker-icon-${kind}`}
        className={DOT_VOTE_ICON_SIZE[size]}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
    </span>
  );
}

// 付箋の上のシールはアイコンだけなので、合わせたときに名前と種類を1行で示す。
function WithStickerTooltip({
  kind,
  phase,
  children,
}: {
  kind: DotVoteKind;
  phase: DotVotePhase;
  children: ReactElement;
}) {
  const locale = useLocale() === "en" ? "en" : "ja";
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent>
          {dotVoteStickerTooltip(kind, phase, locale)}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function DotVoteSticker({
  kind,
  phase,
  count,
  aiCount = 0,
  state,
  onRemove,
  onDragStart,
}: DotVoteStickerProps) {
  const locale = useLocale() === "en" ? "en" : "ja";
  const label = stickerLabel(
    kind,
    phase,
    count,
    locale,
    state === "result" ? Math.min(aiCount, count) : 0,
  );
  const isPreview = state === "preview";
  const pointerOriginRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const didDragRef = useRef(false);
  const shouldShowCount = count > 1;
  const displayedCount = displayCount(count);

  if (state === "result" && count === 0) {
    return null;
  }

  if (state === "result") {
    return (
      <span
        role="img"
        data-state={state}
        aria-label={label}
        className="inline-flex min-w-[55px] items-center"
        style={{ flexBasis: 55, flexGrow: Math.max(count, 1) }}
      >
        <span
          aria-hidden="true"
          data-testid={`dot-vote-result-stack-${kind}`}
          className="relative h-[22px] min-w-[22px] flex-1"
          style={{ maxWidth: 22 + Math.max(count - 1, 0) * 12 }}
        >
          {Array.from({ length: count }, (_, voteIndex) => voteIndex + 1).map(
            (voteNumber) => (
              <span
                // 同じ集計から常に同じ並びになる。票が増えると、
                // 22px の大きさは保ったまま左端間隔だけを狭める。
                key={`${kind}-vote-${voteNumber}`}
                className="absolute top-0"
                style={{
                  left:
                    count <= 1
                      ? 0
                      : `calc((100% - 22px) * ${voteNumber - 1} / ${count - 1})`,
                  zIndex: voteNumber,
                }}
              >
                {/* 人の票を先に、AI の席の票を後ろ（右）に並べる。 */}
                <DotVoteStickerImage
                  kind={kind}
                  size="result"
                  ai={voteNumber > count - Math.min(aiCount, count)}
                />
              </span>
            ),
          )}
        </span>
        <span
          aria-hidden="true"
          data-testid={`dot-vote-result-count-${kind}`}
          className="ml-[15px] min-w-[2ch] shrink-0 text-left text-sm leading-[22px] font-bold text-foreground tabular-nums"
        >
          {count}
        </span>
      </span>
    );
  }

  const content = (
    <span aria-hidden="true" className="relative inline-flex">
      <DotVoteStickerImage kind={kind} />
      {shouldShowCount ? (
        <span
          className={`absolute -right-1 -bottom-1 flex h-4 min-w-4 items-center justify-center rounded-full border bg-white px-0.5 text-xs leading-none font-bold ${DOT_VOTE_COUNT_TONE[kind]}`}
        >
          {displayedCount}
        </span>
      ) : null}
    </span>
  );

  if (onRemove) {
    return (
      <WithStickerTooltip kind={kind} phase={phase}>
        <button
          type="button"
          data-state={state}
          aria-label={removeLabel(kind, phase, count, locale)}
          className={`inline-flex transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${DOT_VOTE_SHAPE[kind]} ${
            onDragStart ? "touch-none cursor-grab active:cursor-grabbing" : ""
          } ${state === "pending" ? "animate-pulse" : ""}`}
          onPointerDown={(event) => {
            pointerOriginRef.current = {
              pointerId: event.pointerId,
              clientX: event.clientX,
              clientY: event.clientY,
            };
            didDragRef.current = false;
            onDragStart?.(event);
          }}
          onPointerMove={(event) => {
            const origin = pointerOriginRef.current;
            if (
              onDragStart &&
              origin?.pointerId === event.pointerId &&
              Math.hypot(
                event.clientX - origin.clientX,
                event.clientY - origin.clientY,
              ) >= DRAG_THRESHOLD_PX
            ) {
              didDragRef.current = true;
            }
          }}
          onPointerCancel={() => {
            pointerOriginRef.current = null;
            didDragRef.current = false;
          }}
          onClick={(event) => {
            if (didDragRef.current) {
              event.preventDefault();
              event.stopPropagation();
              pointerOriginRef.current = null;
              didDragRef.current = false;
              return;
            }
            pointerOriginRef.current = null;
            onRemove();
          }}
        >
          {content}
        </button>
      </WithStickerTooltip>
    );
  }

  const sticker = (
    <span
      role="img"
      data-state={state}
      aria-label={
        isPreview
          ? `${dotVoteStickerName(kind, phase, locale)}${locale === "en" ? " placement" : "を貼る位置"}`
          : label
      }
      className={`inline-flex ${DOT_VOTE_SHAPE[kind]} ${
        isPreview ? "pointer-events-none opacity-50" : ""
      } ${state === "pending" ? "animate-pulse" : ""}`}
    >
      {content}
    </span>
  );

  // ドラッグ中のプレビューは操作対象ではないため、説明を出さない。
  return isPreview ? (
    sticker
  ) : (
    <WithStickerTooltip kind={kind} phase={phase}>
      {sticker}
    </WithStickerTooltip>
  );
}
