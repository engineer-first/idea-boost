// ルーム内の付箋（Note）配列に対して、RoomDO から届く ServerMessage
// （contracts/room-protocol.ts）を適用する純粋関数群。
//
// 「自分がドラッグ中の付箋」については、他クライアント（＝自分自身のエコーを含む）
// からの位置更新を無視し、ローカルの操作を優先する。そうしないと、ドラッグ中に
// 古い位置を運ぶ note:updated/note:drag イベントを受信した瞬間に付箋が
// 巻き戻って見えてしまう。
//
// メンバー参加・進行状態などノート以外のメッセージは、members / phase を
// 別リデューサで扱うため、ここでは notes をそのまま返す（既定挙動）。
import {
  DOT_VOTE_LIMITS,
  type DotVoteKind,
  type DotVoteSticker,
  type ProtocolNote,
  type ServerMessage,
} from "@/contracts/room-protocol";

// アプリケーションで扱うドメインモデル。プロトコル上の付箋と同一の形なので
// contracts の型をそのまま再エクスポートする（重複定義を避ける）。
export type Note = ProtocolNote;

export type ApplyServerMessageOptions = {
  // 現在ローカルでドラッグ操作中の付箋ID（ドラッグしていなければ null）。
  draggingNoteId: string | null;
  /** この付箋に貼る・移すシールのうち、まだ返事の無い物の種類（今届いた返事の分は除く）。 */
  pendingVoteKinds?: ReadonlySet<DotVoteKind>;
};

/**
 * applyServerMessage が付箋の一覧を変えうるメッセージか。変えないメッセージ（移動の途中位置・
 * カーソルなど、約 30 回/秒届くもの）では状態の更新を予約せず、ルームの画面を描き直さない。
 */
export function changesNotes(message: ServerMessage): boolean {
  switch (message.type) {
    case "snapshot":
    case "notes:moved":
    case "note:inserted":
    case "note:updated":
    case "note:deleted":
    case "note:bulk-excluded":
    case "note:bulk-restored":
      return true;
    default:
      return false;
  }
}

export function applyServerMessage(
  notes: Note[],
  message: ServerMessage,
  options: ApplyServerMessageOptions,
): Note[] {
  switch (message.type) {
    case "snapshot": {
      // 接続・再接続時の一括復元。確定状態はサーバーが真実なので、
      // ドラッグ中でも丸ごと置き換える。
      return message.notes;
    }

    case "notes:moved": {
      const updates = new Map(message.notes.map((note) => [note.id, note]));
      return notes.map((note) => updates.get(note.id) ?? note);
    }

    case "note:inserted": {
      const exists = notes.some((n) => n.id === message.note.id);
      if (!exists) {
        return [...notes, message.note];
      }
      return notes.map((n) => (n.id === message.note.id ? message.note : n));
    }

    case "note:updated": {
      return notes.map((n) => {
        if (n.id !== message.note.id) {
          return n;
        }
        const note = {
          ...message.note,
          dotVotes: mergeLocalDotVotes(
            n.dotVotes,
            message.note.dotVotes,
            options.pendingVoteKinds,
          ),
        };
        if (options.draggingNoteId === n.id) {
          // 自分がドラッグ中の位置はローカル優先で保持し、他フィールドのみ反映する。
          return { ...note, x: n.x, y: n.y };
        }
        return note;
      });
    }

    case "note:deleted": {
      return notes.filter((n) => n.id !== message.noteId);
    }

    case "note:bulk-excluded":
    case "note:bulk-restored": {
      // 各付箋の状態は先行する note:updated で反映済み。これは送信元へ
      // 実件数と Undo 用 ID を知らせる確定通知なので配列自体は変えない。
      return notes;
    }

    case "note:content-saved":
    case "note:content-status-result":
    case "phase:save-requested":
    case "notes:move-preview":
    case "notes:move-ended":
    case "group:revision":
    case "note:share:result":
    case "note:move:result":
    case "note:drag:result":
    case "idea-map:state":
    case "member_joined":
    case "member_left":
    case "phase:updated":
    case "sharing:updated":
    case "timer:updated":
    case "group:updated":
    case "group:deleted":
    case "decision:updated":
    case "outcome:published":
    case "cursor:updated":
    case "cursor:drag-ended":
    case "cursor:left":
    case "view:updated":
    case "presenter-follow:status":
    case "reaction:received":
    case "member_vote_status":
    case "phase:progress":
    case "phase:notice":
    case "member:renamed":
    case "member:avatar-updated":
    case "member:removed":
    case "room:renamed":
    case "room:entry-lock-changed":
    case "room:step-minutes-changed":
    case "room:idea-map-settings-changed":
    case "room:skipped-steps-changed":
    case "room:flow-steps-changed":
    case "room:board-mode-changed":
    case "room:start-phase-changed":
    case "room:board-features-changed":
    case "room:note-style-changed":
    case "stroke:added":
    case "stroke:deleted":
    case "image:added":
    case "image:placed":
    case "image:deleted":
    case "branch:added":
    case "branch:reordered":
    case "branch:sided":
    case "branch:deleted":
    case "room:recipe-consulted":
    case "stitch-prompt:examples-updated":
    case "outcome-break:updated":
    case "writing-interview:ready":
    case "free-presentation:updated":
    case "free-investment:mine":
    case "free-investment:result":
    case "prd-card:updated":
    case "prd-card:resized":
    case "graph-card:moved":
    case "outcome-item:moved":
    case "touch-screen:updated":
    case "touch-screen:writings":
    case "ai-requests:updated":
    case "card-requests:updated":
    case "outcome-graph:changed":
    case "group:auto:state":
    case "group:auto:proposal":
    case "note:search-near:result":
    case "word-swaps:result":
    case "ai-seat:joined":
    case "ai-seat:left":
    case "shape:added":
    case "shape:updated":
    case "shape:deleted":
    case "error": {
      // ノート以外の状態は別リデューサが担当する（room-reducer.ts）。
      // グループ・フェーズの同期は RoomBoard 側で管理するため、ここでは付箋状態を変えない。
      // 通知・ログはコンテナ（room-board.tsx）の責務。ここでは notes に触れない。
      return notes;
    }

    default: {
      const _exhaustive: never = message;
      return _exhaustive;
    }
  }
}

// 返事を待っている票がある種類だけ、手元の票数を残す。ほかはサーバーの票数にそろえる
// （同じ人の別の端末で外した票も、続けて外した票も、この画面に残さない）。
function mergeLocalDotVotes(
  current: Note["dotVotes"],
  incoming: Note["dotVotes"],
  pendingKinds: ReadonlySet<DotVoteKind> = new Set(),
): Note["dotVotes"] {
  const merge = (kind: DotVoteKind) =>
    pendingKinds.has(kind)
      ? mergeLocalDotVote(current[kind], incoming[kind])
      : incoming[kind];
  return { subjective: merge("subjective"), objective: merge("objective") };
}

function mergeLocalDotVote(
  current: Note["dotVotes"][DotVoteKind],
  incoming: Note["dotVotes"][DotVoteKind],
): Note["dotVotes"][DotVoteKind] {
  if (current.ownCount <= incoming.ownCount) {
    return incoming;
  }

  if (incoming.count === undefined) {
    const projected = {
      ...incoming,
      votedByMe: true,
      ownCount: current.ownCount,
    };
    delete projected.count;
    return projected;
  }

  return {
    count: incoming.count + current.ownCount - incoming.ownCount,
    votedByMe: true,
    ownCount: current.ownCount,
  };
}

export type LocalVoteResult = {
  notes: Note[];
  accepted: boolean;
};

// パレットからドロップしたシールを、サーバー応答前にも付箋上の指定座標へ出す。
// 集計値は従来どおり dotVotes に維持し、結果UIがそのまま読めるようにする。
export function addVoteStickerLocally(
  notes: Note[],
  noteId: string,
  sticker: DotVoteSticker,
): LocalVoteResult {
  const target = notes.find((note) => note.id === noteId);
  if (
    !target ||
    countOwnVotes(notes, sticker.kind) >= DOT_VOTE_LIMITS[sticker.kind]
  ) {
    return { notes, accepted: false };
  }
  const summary = target.dotVotes[sticker.kind];
  return {
    accepted: true,
    notes: notes.map((note) =>
      note.id === noteId
        ? {
            ...note,
            dotVotes: {
              ...note.dotVotes,
              [sticker.kind]: {
                ...withUpdatedCount(summary, (summary.count ?? 0) + 1),
                votedByMe: true,
                ownCount: summary.ownCount + 1,
              },
            },
            dotVoteStickers: [...note.dotVoteStickers, sticker],
          }
        : note,
    ),
  };
}

export function removeVoteStickerLocally(
  notes: Note[],
  stickerId: string,
): LocalVoteResult {
  const target = notes.find((note) =>
    note.dotVoteStickers.some((sticker) => sticker.id === stickerId),
  );
  if (!target) return { notes, accepted: false };
  const sticker = target.dotVoteStickers.find(({ id }) => id === stickerId);
  if (!sticker) return { notes, accepted: false };
  const summary = target.dotVotes[sticker.kind];
  const ownCount = Math.max(0, summary.ownCount - 1);
  return {
    accepted: true,
    notes: notes.map((note) =>
      note.id === target.id
        ? {
            ...note,
            dotVotes: {
              ...note.dotVotes,
              [sticker.kind]: {
                ...withUpdatedCount(
                  summary,
                  Math.max(0, (summary.count ?? 0) - 1),
                ),
                votedByMe: ownCount > 0,
                ownCount,
              },
            },
            dotVoteStickers: note.dotVoteStickers.filter(
              ({ id }) => id !== stickerId,
            ),
          }
        : note,
    ),
  };
}

// 投票上限は「シールの総枚数」なので、付箋をまたぐ移動では総数を増減させない。
// ただし、付箋ごとの集計は移動元から1票減らし、移動先へ1票増やす。
// 対象シールが見つからない場合は、古い画面や重複イベントを受けても状態を変えない。
export function moveVoteStickerLocally(
  notes: Note[],
  stickerId: string,
  noteId: string,
  x: number,
  y: number,
): LocalVoteResult {
  const source = notes.find((note) =>
    note.dotVoteStickers.some((sticker) => sticker.id === stickerId),
  );
  const target = notes.find((note) => note.id === noteId);
  const sticker = source?.dotVoteStickers.find(({ id }) => id === stickerId);
  if (!source || !target || !sticker) {
    return { notes, accepted: false };
  }

  const movedSticker = { ...sticker, x, y };
  if (source.id === target.id) {
    return {
      accepted: true,
      notes: notes.map((note) =>
        note.id !== source.id
          ? note
          : {
              ...note,
              dotVoteStickers: note.dotVoteStickers.map((candidate) =>
                candidate.id === stickerId ? movedSticker : candidate,
              ),
            },
      ),
    };
  }

  const sourceSummary = source.dotVotes[sticker.kind];
  const targetSummary = target.dotVotes[sticker.kind];
  const sourceOwnCount = Math.max(0, sourceSummary.ownCount - 1);

  const sourceVoteSummary = {
    ...withUpdatedCount(
      sourceSummary,
      Math.max(0, (sourceSummary.count ?? 0) - 1),
    ),
    votedByMe: sourceOwnCount > 0,
    ownCount: sourceOwnCount,
  };
  const targetVoteSummary = {
    ...withUpdatedCount(targetSummary, (targetSummary.count ?? 0) + 1),
    votedByMe: true,
    ownCount: targetSummary.ownCount + 1,
  };

  return {
    accepted: true,
    notes: notes.map((note) => {
      if (note.id === source.id) {
        return {
          ...note,
          dotVotes: {
            ...note.dotVotes,
            [sticker.kind]: sourceVoteSummary,
          },
          dotVoteStickers: note.dotVoteStickers.filter(
            ({ id }) => id !== stickerId,
          ),
        };
      }
      if (note.id === target.id) {
        return {
          ...note,
          dotVotes: {
            ...note.dotVotes,
            [sticker.kind]: targetVoteSummary,
          },
          dotVoteStickers: [...note.dotVoteStickers, movedSticker],
        };
      }
      return note;
    }),
  };
}

// 取り消し操作がサーバーで拒否されたときに、削除前の個別シールを戻す。
// 上限チェックは再適用しない（もともと存在していた1票の復元であるため）。
export function restoreVoteStickerLocally(
  notes: Note[],
  noteId: string,
  sticker: DotVoteSticker,
): LocalVoteResult {
  const target = notes.find((note) => note.id === noteId);
  if (!target || target.dotVoteStickers.some(({ id }) => id === sticker.id)) {
    return { notes, accepted: false };
  }

  const summary = target.dotVotes[sticker.kind];
  return {
    accepted: true,
    notes: notes.map((note) =>
      note.id !== noteId
        ? note
        : {
            ...note,
            dotVotes: {
              ...note.dotVotes,
              [sticker.kind]: {
                ...withUpdatedCount(summary, (summary.count ?? 0) + 1),
                votedByMe: true,
                ownCount: summary.ownCount + 1,
              },
            },
            dotVoteStickers: [...note.dotVoteStickers, sticker],
          },
    ),
  };
}

function countOwnVotes(notes: Note[], kind: DotVoteKind): number {
  return notes.reduce((count, note) => count + note.dotVotes[kind].ownCount, 0);
}

export function voteNoteLocally(
  notes: Note[],
  noteId: string,
  kind: DotVoteKind,
): LocalVoteResult {
  const target = notes.find((note) => note.id === noteId);
  if (!target) {
    return { notes, accepted: false };
  }

  const summary = target.dotVotes[kind];
  if (kind === "subjective" && summary.ownCount > 0) {
    return resetNoteVoteLocally(notes, noteId, kind);
  }

  if (countOwnVotes(notes, kind) >= DOT_VOTE_LIMITS[kind]) {
    return { notes, accepted: false };
  }

  return {
    accepted: true,
    notes: notes.map((note) =>
      note.id === noteId
        ? {
            ...note,
            dotVotes: {
              ...note.dotVotes,
              [kind]: {
                ...withUpdatedCount(summary, (summary.count ?? 0) + 1),
                votedByMe: true,
                ownCount: summary.ownCount + 1,
              },
            },
          }
        : note,
    ),
  };
}

export function resetNoteVoteLocally(
  notes: Note[],
  noteId: string,
  kind: DotVoteKind,
): LocalVoteResult {
  const target = notes.find((note) => note.id === noteId);
  if (!target) {
    return { notes, accepted: false };
  }

  const summary = target.dotVotes[kind];
  if (summary.ownCount <= 0) {
    return { notes, accepted: false };
  }

  return {
    accepted: true,
    notes: notes.map((note) =>
      note.id === noteId
        ? {
            ...note,
            dotVotes: {
              ...note.dotVotes,
              [kind]: {
                ...withUpdatedCount(
                  summary,
                  Math.max(0, (summary.count ?? 0) - summary.ownCount),
                ),
                votedByMe: false,
                ownCount: 0,
              },
            },
          }
        : note,
    ),
  };
}

// シールを1枚だけ外すためのローカル反映。note:vote-reset の全消去とは用途を
// 分け、客観票の一部を別の付箋へ付け替えられるようにする。
export function removeOneNoteVoteLocally(
  notes: Note[],
  noteId: string,
  kind: DotVoteKind,
): LocalVoteResult {
  const target = notes.find((note) => note.id === noteId);
  if (!target) return { notes, accepted: false };

  const summary = target.dotVotes[kind];
  if (summary.ownCount <= 0) return { notes, accepted: false };

  const ownCount = summary.ownCount - 1;
  return {
    accepted: true,
    notes: notes.map((note) =>
      note.id === noteId
        ? {
            ...note,
            dotVotes: {
              ...note.dotVotes,
              [kind]: {
                ...withUpdatedCount(
                  summary,
                  Math.max(0, (summary.count ?? 0) - 1),
                ),
                votedByMe: ownCount > 0,
                ownCount,
              },
            },
          }
        : note,
    ),
  };
}

function withUpdatedCount(
  summary: Note["dotVotes"][DotVoteKind],
  count: number,
): Pick<Note["dotVotes"][DotVoteKind], "count"> | Record<string, never> {
  return summary.count === undefined ? {} : { count };
}
