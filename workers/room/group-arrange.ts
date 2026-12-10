// 本流の整理のステップで、選んだ付箋を人の手でグループにする・解く。
// 本流のグループは付箋の近さで決まる（contracts/grouping.ts）ので、所属を直接書き換えず、
// 付箋を寄せて並べる・離して並べる移動として行う。AI でグループ分けの当てはめと同じく
// 移動の記録に残り、「移動を元に戻す」で位置とグループが一緒に戻る。
import { layoutAutoGroups } from "../../contracts/auto-grouping";
import { calculateClusters, reorganizeGroups } from "../../contracts/grouping";
import { isGroupingStep, notePhaseOf } from "../../contracts/phase";
import { listPhaseGroups } from "./groups";
import type { MessageHandlers } from "./handler-context";
import { replyForbidden } from "./handler-context";
import { placeNotesAsMove } from "./move-operations";
import { listSharedNotes } from "./notes";
import { getPhase } from "./phase";

export const groupArrangeHandlers: MessageHandlers<"group:arrange"> = {
  "group:arrange": (ctx, message) => {
    const phase = getPhase(ctx.sql);
    const notePhase = notePhaseOf(phase);
    if (!isGroupingStep(phase) || notePhase === null) {
      replyForbidden(ctx);
      return;
    }
    const shared = listSharedNotes(ctx.sql, notePhase);
    const selected = new Set(message.noteIds);
    if (![...selected].every((id) => shared.some((note) => note.id === id))) {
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
