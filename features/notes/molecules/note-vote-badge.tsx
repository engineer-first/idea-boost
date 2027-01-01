import type { DotVoteKind } from "@/contracts/room-protocol";
import {
  type DotVotePhase,
  DotVoteSticker,
  VOTE_BADGE_STAMP_SHIFT,
  type VoteDisplayMode,
} from "@/features/dot-vote";
import type { DecidedNotePlacement } from "../logic/decided-note-placement";
import type { Note } from "../logic/notes-reducer";

// 票の札の置き方。札はどの付箋でも右下に貼る。shift は、ほかの札やはんこを避けて下の辺に沿って
// 左へずらす幅（px）、drop は左に空きが無いときに下へ送る幅（px）、raised は隣の付箋に掛かるので
// 縁取って前に出すか。
export type VoteBadgePlacement = {
  shift: number;
  drop?: number;
  raised: boolean;
};

// 札は付箋の右下の角から横へ 8px はみ出し、縦は内側へ 8px（本文の余白）だけ入れて残りを外へ出す
// （高さ 28px なので外へ 20px。vote-badge.ts の voteBadgeRect）。
const VOTE_BADGE_POSITION_CLASS = "-right-2 -bottom-5";

// 隣の付箋に掛かるときは、白で縁取って隣の文字から浮かせる。
const VOTE_BADGE_RAISED_CLASS =
  "[filter:drop-shadow(0_0_1.5px_var(--background))_drop-shadow(0_0_1.5px_var(--background))_drop-shadow(0_2px_4px_rgb(15_23_42/0.3))]";

/** 付箋に貼った票を見せる・取り消す・つかんで貼り直すのに使う値。 */
export type NoteVoteBadgeVote = {
  // シールの名前はフェーズで変わる（課題・問いは「いいね」、アイデアは「需要ありそう」）。
  phase: DotVotePhase;
  displayMode: VoteDisplayMode;
  canVote: boolean;
  pendingOperations: ReadonlyArray<{
    noteId: string;
    kind: DotVoteKind;
    stickerId?: string;
  }>;
  onVoteRemove: (noteId: string, kind: DotVoteKind) => void;
  onStickerRemove?: (stickerId: string) => void;
  onStickerDragStart?: (
    stickerId: string,
    kind: DotVoteKind,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => void;
};

/**
 * 付箋の票の札。投票中は自分の票だけを、結果では全員の票を、種類ごとに 1 枚にまとめる。
 * 出す票が無ければ null を返す（付箋が、札の置き場ごと作らない）。
 */
export function noteVoteBadge({
  note,
  vote,
  disabled,
  placement,
  isDecided,
  decisionPlacement,
  previousLabel,
}: {
  note: Note;
  vote: NoteVoteBadgeVote;
  disabled: boolean;
  placement: VoteBadgePlacement | undefined;
  isDecided: boolean;
  decisionPlacement: DecidedNotePlacement | undefined;
  /** 決選投票の前の票の、読み上げの名前。 */
  previousLabel: string;
}) {
  // 盤面が置き方を渡さない所（付箋を単体で描く所）でも、右下のはんこには重ねない。
  const shift =
    placement?.shift ??
    (isDecided && decisionPlacement?.stampCorner === "bottom-right"
      ? VOTE_BADGE_STAMP_SHIFT
      : 0);
  const drop = placement?.drop ?? 0;
  const pendingVoteStickerIds = new Set(
    vote.pendingOperations
      .filter(({ stickerId }) => stickerId !== undefined)
      .map(({ stickerId }) => stickerId)
      .filter((stickerId): stickerId is string => stickerId !== undefined),
  );
  const pendingVoteKinds = vote.pendingOperations
    .filter(
      ({ noteId, stickerId }) => noteId === note.id && stickerId === undefined,
    )
    .map(({ kind }) => kind);
  const items = (["subjective", "objective"] as const).flatMap((kind) => {
    if (vote.displayMode === "result") {
      const count = note.dotVotes[kind].count ?? 0;
      if (count <= 0) return [];
      return [
        <DotVoteSticker
          key={kind}
          kind={kind}
          count={count}
          aiCount={
            note.dotVoteStickers.filter(
              (sticker) => sticker.ai === true && sticker.kind === kind,
            ).length
          }
          state="result"
          phase={vote.phase}
          jitterSeed={note.id}
        />,
      ];
    }
    if (vote.displayMode !== "voting") return [];
    // 投票中は自分の票だけを、種類ごとに 1 枚の札にまとめる。札を押すと、その種類で
    // 最後に貼った 1 票を取り消し、つかんで動かすと同じ 1 票を別の付箋へ貼り直せる。
    const stickers = note.dotVoteStickers.filter(
      (sticker) => sticker.kind === kind,
    );
    const count =
      stickers.length > 0 ? stickers.length : note.dotVotes[kind].ownCount;
    if (count <= 0) return [];
    const last = stickers.at(-1);
    const pending =
      pendingVoteKinds.includes(kind) ||
      stickers.some((sticker) => pendingVoteStickerIds.has(sticker.id));
    const interactive = !disabled && vote.canVote && !pending;
    return [
      <span
        key={kind}
        // 盤面は、自分の票の札への押下を付箋への投票と分けるのにこの印を使う。
        data-vote-own-badge={kind}
        className="pointer-events-auto inline-flex"
      >
        <DotVoteSticker
          kind={kind}
          phase={vote.phase}
          count={count}
          state={pending ? "pending" : "confirmed"}
          jitterSeed={note.id}
          stickerIds={stickers.map((sticker) => sticker.id)}
          onRemove={
            !interactive
              ? undefined
              : last === undefined || vote.onStickerRemove === undefined
                ? () => vote.onVoteRemove(note.id, kind)
                : () => vote.onStickerRemove?.(last.id)
          }
          onDragStart={
            !interactive ||
            last === undefined ||
            vote.onStickerDragStart === undefined
              ? undefined
              : (event) => vote.onStickerDragStart?.(last.id, kind, event)
          }
        />
      </span>,
    ];
  });
  // 決選投票の前の投票の票。消さずに、今の票の手前へ灰色の小さな札で残す。
  const previousVoteItems =
    note.previousVotes &&
    (vote.displayMode === "result" || vote.displayMode === "voting")
      ? (["subjective", "objective"] as const).flatMap((kind) => {
          const count = note.previousVotes?.[kind] ?? 0;
          if (count <= 0) return [];
          return [
            <DotVoteSticker
              key={kind}
              kind={kind}
              count={count}
              state="result"
              phase={vote.phase}
              jitterSeed={`${note.id}:previous`}
            />,
          ];
        })
      : [];
  if (previousVoteItems.length > 0)
    items.unshift(
      <fieldset
        key="previous"
        aria-label={previousLabel}
        className="m-0 flex min-w-0 origin-right scale-75 items-center gap-1 border-0 p-0 opacity-80 grayscale"
      >
        {previousVoteItems}
      </fieldset>,
    );
  if (items.length === 0) return null;
  return (
    <div
      data-testid="note-vote-badge"
      data-shift={shift || undefined}
      data-drop={drop || undefined}
      data-raised={placement?.raised || undefined}
      className={`pointer-events-none absolute flex items-center gap-1 ${VOTE_BADGE_POSITION_CLASS} ${
        placement?.raised ? VOTE_BADGE_RAISED_CLASS : ""
      }`}
      style={
        shift > 0 || drop > 0
          ? {
              transform: [
                shift > 0 && `translateX(-${shift}px)`,
                drop > 0 && `translateY(${drop}px)`,
              ]
                .filter(Boolean)
                .join(" "),
            }
          : undefined
      }
    >
      {items}
    </div>
  );
}
