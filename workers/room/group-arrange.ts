// 本流の整理のステップで、選んだ付箋を人の手でグループにする・解く。
// フリーボードでは、選んだ付箋をグループにするときに、重心のあたりへ寄せて小さいまとまりにする
// （グループは所属で決まる。解くのは付箋を動かさない group:delete）。
// 本流のグループは付箋の近さで決まる（contracts/grouping.ts）ので、所属を直接書き換えず、
// 付箋を寄せて並べる・離して並べる移動として行う。AI でグループ分けの当てはめと同じく
// 移動の記録に残り、「移動を元に戻す」で位置とグループが一緒に戻る。
import {
  gatherFreeBoardGroup,
  layoutAutoGroups,
} from "../../contracts/auto-grouping";
import { calculateClusters, reorganizeGroups } from "../../contracts/grouping";
import { isGroupingStep, notePhaseOf } from "../../contracts/phase";
import type { ClientMessage } from "../../contracts/room-protocol";
import {
  isFreeBoardGroupingFrozen,
  listGroups,
  listPhaseGroups,
} from "./groups";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { placeNotesAsMove, storedMoveResult } from "./move-operations";
import { listSharedNotes } from "./notes";
import { getPhase } from "./phase-store";

export const groupArrangeHandlers: MessageHandlers<"group:arrange"> = {
  "group:arrange": (ctx, message) => {
    // 同じ操作を送り直したときは、前の結果を返す（AI でグループ分けの当てはめと同じ）。
    const previous = storedMoveResult(ctx, message.operationId);
    if (previous) {
      ctx.reply(previous);
      return;
    }
    const phase = getPhase(ctx.sql);
    const notePhase = notePhaseOf(phase);
    if (phase.kind === "free" && notePhase !== null) {
      gatherOnFreeBoard(ctx, message, notePhase);
      return;
    }
    if (!isGroupingStep(phase) || notePhase === null) {
      replyForbidden(ctx);
      return;
    }
    const shared = listSharedNotes(ctx.sql, notePhase);
    const selected = new Set(message.noteIds);
    // 選べるのは、今のフェーズの除外していない共有付箋だけ（手でグループを作るときと同じ）。
    if (
      ![...selected].every((id) =>
        shared.some((note) => note.id === id && !note.excluded),
      )
    ) {
      replyForbidden(ctx);
      return;
    }
    // 解くときは、選んだ付箋の入っているまとまりの付箋をすべて離す。
    const moving =
      message.mode === "group"
        ? selected
        : new Set(
            calculateClusters(shared)
              .filter((cluster) => cluster.some((id) => selected.has(id)))
              .flat()
              .concat([...selected]),
          );
    const notes = shared.filter((note) => moving.has(note.id));
    const others = shared.filter((note) => !moving.has(note.id));
    // グループにするときは 1 つのまとまりに、解くときは 1 枚ずつ離して並べる。
    // ほかの付箋に重なる（混ざる）なら、その下へずらす。
    const placements = layoutAutoGroups(
      notes,
      message.mode === "group" ? [{ noteIds: [...moving] }] : [],
      others,
    );
    const current = listPhaseGroups(ctx.sql, notePhase).map(
      ({ id, name, noteIds }) => ({ id, name, noteIds }),
    );
    ctx.reply(
      placeNotesAsMove(
        ctx,
        message.operationId,
        { groupArrange: { operationId: message.operationId } },
        placements,
        () => reorganizeGroups(listSharedNotes(ctx.sql, notePhase), current),
      ),
    );
  },
};

function gatherOnFreeBoard(
  ctx: HandlerCtx,
  message: Extract<ClientMessage, { type: "group:arrange" }>,
  notePhase: number,
): void {
  const name = message.name;
  if (
    message.mode !== "group" ||
    name === undefined ||
    isFreeBoardGroupingFrozen(ctx.sql)
  ) {
    replyForbidden(ctx);
    return;
  }
  const shared = listSharedNotes(ctx.sql, notePhase);
  const selected = new Set(message.noteIds);
  if (
    selected.size < 2 ||
    ![...selected].every((id) =>
      shared.some((note) => note.id === id && !note.excluded),
    )
  ) {
    replyForbidden(ctx);
    return;
  }
  const placements = gatherFreeBoardGroup(
    shared.filter((note) => selected.has(note.id)),
    shared.filter((note) => !selected.has(note.id)),
  );
  ctx.reply(
    placeNotesAsMove(
      ctx,
      message.operationId,
      { groupArrange: { operationId: message.operationId } },
      placements,
      () => [
        // 付箋は 1 つのグループにだけ入る。選んだ付箋は前のグループから抜き、1 枚だけ残ったグループは無くす。
        ...listGroups(ctx.sql).flatMap(({ id, name, noteIds }) => {
          const remaining = noteIds.filter((noteId) => !selected.has(noteId));
          return remaining.length >= 2
            ? [{ id, name, noteIds: remaining }]
            : [];
        }),
        { id: crypto.randomUUID(), name, noteIds: [...selected] },
      ],
    ),
  );
}
