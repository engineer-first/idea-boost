import {
  canSendSharingReaction,
  SHARING_REACTION_FAIR_SHARE,
} from "../../contracts/sharing-reactions";
import type { MessageHandlers } from "./handler-context";
import { isMember } from "./members";
import { getPhase, getPhaseRevision } from "./phase-store";

export const sharingReactionHandlers: MessageHandlers<"reaction:send"> = {
  "reaction:send": (ctx, message) => {
    // 参加先確認の非同期待機中に期限・在籍が失効した場合も配信しない。
    if (
      !ctx.broadcaster.authorize(ctx.ws) ||
      ctx.authorizeMutation?.() === false
    )
      return;
    if (
      !canSendSharingReaction(getPhase(ctx.sql)) ||
      message.phaseRevision !== getPhaseRevision(ctx.sql)
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message:
          "リアクションは現在の課題・問い・アイデアの共有画面で送れます。",
      });
      return;
    }
    const reserved = ctx.broadcaster.reserveReaction(
      ctx.ws,
      message.count ?? 1,
    );
    if (!reserved) return;
    const recent = Math.min(reserved.recent, SHARING_REACTION_FAIR_SHARE);
    // 匿名にするため、送った人を示す値は何も載せない。本文・票・座標も含めず、保存・再送しない。
    ctx.broadcaster.broadcastReaction(
      {
        type: "reaction:received",
        id: crypto.randomUUID(),
        kind: message.kind,
        ...(message.count === undefined ? {} : { count: message.count }),
        ...(recent === 0 ? {} : { recent }),
        phaseRevision: message.phaseRevision,
      },
      (userId) => isMember(ctx.sql, userId),
    );
  },
};
