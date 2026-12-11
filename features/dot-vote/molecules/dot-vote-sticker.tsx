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
import {
  VOTE_BADGE_STICKER_PX,
  voteBadgeStackWidth,
  voteBadgeStickerCount,
  voteBadgeStickerStep,
  voteStickerJitter,
} from "../logic/vote-badge";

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
  /** 重ねたシールの傾きとずれを決める元（付箋の ID）。全員の画面で同じ貼り方に見せる。 */
  jitterSeed?: string;
  /** 投票中の自分の票のシール ID（貼った順）。札の中の各シールに付け、何枚貼ったかを示す。 */
  stickerIds?: readonly string[];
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

// 付箋の角の札の枠。種類の色を薄めて、シールと数字より目立たせない。
const DOT_VOTE_BADGE_TONE = {
  subjective: "border-vote-subjective/45",
  objective: "border-vote-objective/45",
} satisfies Record<DotVoteKind, string>;

// 貼る位置のプレビューはシール 1 枚の形で示す。
const DOT_VOTE_PREVIEW_SHAPE = {
  subjective: "rounded-full",
  objective: "rounded-md",
} satisfies Record<DotVoteKind, string>;

type DotVoteStickerImageSize = "default" | "palette" | "result" | "badge";

const DOT_VOTE_IMAGE_SIZE = {
  default: "size-7",
  palette: "size-10",
  result: "size-[22px]",
  badge: "size-[18px]",
} satisfies Record<DotVoteStickerImageSize, string>;

const DOT_VOTE_ICON_SIZE = {
  default: "size-4",
  palette: "size-5",
  result: "size-3.5",
  badge: "size-3",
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

// 札の中に、票の数だけシールを少しずつ重ねる（10 枚まで）。手で雑に貼った感じを出すため、
// シールごとに決まった傾きとずれを付ける。人の票を先に、AI の席の票を後ろ（右）に並べる。
function VoteBadgeStack({
  kind,
  count,
  aiCount,
  seed,
  stickerIds,
}: {
  kind: DotVoteKind;
  count: number;
  aiCount: number;
  seed: string;
  stickerIds?: readonly string[];
}) {
  const shown = voteBadgeStickerCount(count);
  const step = voteBadgeStickerStep(shown);
  const aiShown = Math.min(Math.max(aiCount, 0), shown);
  return (
    <span
      aria-hidden="true"
      className="relative block shrink-0"
      style={{
        width: voteBadgeStackWidth(shown),
        height: VOTE_BADGE_STICKER_PX,
      }}
    >
      {Array.from({ length: shown }, (_, index) => index).map((index) => {
        const { rotate, dx, dy } = voteStickerJitter(`${seed}:${kind}`, index);
        return (
          <span
            key={`${kind}-vote-${index}`}
            data-vote-sticker-id={stickerIds?.[index]}
            className="absolute top-0"
            style={{
              left: index * step,
              zIndex: index + 1,
              transform: `translate(${dx}px, ${dy}px) rotate(${rotate}deg)`,
            }}
          >
            <DotVoteStickerImage
              kind={kind}
              size="badge"
              ai={index >= shown - aiShown}
            />
          </span>
        );
      })}
    </span>
  );
}

// 付箋の角にはみ出して貼る札。数字を主にし、シールの重なりで多さも見せる。
function VoteBadge({
  kind,
  count,
  aiCount = 0,
  seed,
  stickerIds,
}: {
  kind: DotVoteKind;
  count: number;
  aiCount?: number;
  seed: string;
  stickerIds?: readonly string[];
}) {
  return (
    <span
      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border-[1.5px] bg-background pr-2 pl-1 shadow-sm ${DOT_VOTE_BADGE_TONE[kind]}`}
    >
      <VoteBadgeStack
        kind={kind}
        count={count}
        aiCount={aiCount}
        seed={seed}
        stickerIds={stickerIds}
      />
      <span
        aria-hidden="true"
        data-testid={`dot-vote-badge-count-${kind}`}
        className="text-[17px] leading-none font-black text-foreground tabular-nums"
      >
        {count}
      </span>
    </span>
  );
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
  jitterSeed,
  stickerIds,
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

  if (state === "result" && count === 0) {
    return null;
  }

  const seed = jitterSeed ?? kind;

  if (state === "result") {
    return (
      <span
        role="img"
        data-state={state}
        aria-label={label}
        className="inline-flex"
      >
        <VoteBadge
          kind={kind}
          count={count}
          aiCount={Math.min(aiCount, count)}
          seed={seed}
        />
      </span>
    );
  }

  const content = isPreview ? (
    <span aria-hidden="true" className="relative inline-flex">
      <DotVoteStickerImage kind={kind} />
    </span>
  ) : (
    <span aria-hidden="true" className="inline-flex">
      <VoteBadge
        kind={kind}
        count={count}
        seed={seed}
        stickerIds={stickerIds}
      />
    </span>
  );

  if (onRemove) {
    return (
      <WithStickerTooltip kind={kind} phase={phase}>
        <button
          type="button"
          data-state={state}
          aria-label={removeLabel(kind, phase, count, locale)}
          className={`inline-flex rounded-full transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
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
      className={`inline-flex ${isPreview ? DOT_VOTE_PREVIEW_SHAPE[kind] : "rounded-full"} ${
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
