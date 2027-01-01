import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
  IdeaMapSettingsSchema,
} from "../../contracts/idea-map-settings";
import { isLobby } from "../../contracts/phase";
import { type MessageHandlers, replyForbidden } from "./handler-context";
import { isMember } from "./members";
import { getPhase } from "./phase-store";

export function getIdeaMapSettings(sql: SqlStorage): IdeaMapSettings {
  const row = sql
    .exec("SELECT y_label, x_label, background FROM idea_map_settings")
    .toArray()[0];
  if (!row) return DEFAULT_IDEA_MAP_SETTINGS;
  return IdeaMapSettingsSchema.parse({
    axisLabels:
      row.y_label === null || row.x_label === null
        ? null
        : { y: row.y_label, x: row.x_label },
    background: row.background,
  });
}

// 2軸マップの設定は、開始待ちの間に在籍する参加者全員が同じ権限で変える
// （ホストなし、ADR 0025）。始まった後は付箋を置いている最中の意味が変わるため変えない。
export const ideaMapSettingsHandlers: MessageHandlers<"room:idea-map-settings"> =
  {
    "room:idea-map-settings": (ctx, message) => {
      if (
        ctx.authorizeMutation?.() === false ||
        !isMember(ctx.sql, ctx.userId) ||
        !isLobby(getPhase(ctx.sql))
      ) {
        replyForbidden(ctx);
        return;
      }
      const { axisLabels, background } = message.settings;
      ctx.sql.exec(
        "INSERT INTO idea_map_settings(id,y_label,x_label,background) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET y_label=excluded.y_label,x_label=excluded.x_label,background=excluded.background",
        axisLabels?.y ?? null,
        axisLabels?.x ?? null,
        background,
      );
      ctx.broadcaster.broadcastToAll({
        type: "room:idea-map-settings-changed",
        ideaMapSettings: getIdeaMapSettings(ctx.sql),
        operationId: message.operationId,
      });
    },
  };
