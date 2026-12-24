"use client";

import { useTranslations } from "next-intl";
import { TouchPrdResultSchema } from "@/contracts/card-requests";
import { PRD_SECTION_BODY_MAX } from "@/contracts/outcome-prd";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { claudeStartUrl } from "../logic/claude-start-url";
import { touchPrdText } from "../logic/touch-prd-text";
import type { CardRequestsControls } from "../logic/use-card-requests";
import type { TouchUse } from "../logic/use-touch-counts";
import type { useTouchScreens } from "../logic/use-touch-screens";
import type { TouchPrdState } from "../molecules/touch-screen-card";
import type { TouchCardExtras } from "../organisms/touch-screen-graph-card";

/** 触れる画面案のカードごとの、自分の AI に頼む口と、企画書に入れる口（ADR 0075）。 */
export function useTouchExtras({
  originRoomId,
  signedIn,
  onConnect,
  touch,
  ai,
  count,
}: {
  originRoomId: string | null;
  signedIn: boolean;
  /** ログインしていない人だけに出す、つなぐ入口。 */
  onConnect?: () => void;
  touch?: Pick<ReturnType<typeof useTouchScreens>, "controlsOf">;
  ai?: { listening: boolean; requests: CardRequestsControls };
  count: (cardId: string, what: TouchUse) => void;
}): (cardId: string, number: number) => TouchCardExtras {
  const t = useTranslations("app.touchScreen");
  async function addToPrd(
    cardId: string,
    number: number,
  ): Promise<TouchPrdState> {
    const pages = touch?.controlsOf(cardId)?.sharedPages();
    if (!pages || !originRoomId) return "error";
    const text = touchPrdText(pages, {
      heading: t("prd.heading", { n: number }),
      choice: (items) => t("prd.choice", { items }),
      field: (label) => t("prd.field", { label }),
      list: (items) => t("prd.list", { items }),
      action: (label) => t("prd.action", { label }),
      picked: t("picked"),
      separator: t("prd.separator"),
    });
    if (text.length > PRD_SECTION_BODY_MAX) return "full";
    try {
      const response = await fetch(
        `/api/completed-rooms/${encodeURIComponent(originRoomId)}/touch-screens/${encodeURIComponent(cardId)}/prd`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        },
      );
      // ログインが切れた・成果を見られない人は、押し直しても入らない。
      if ([401, 403, 404].includes(response.status)) return "denied";
      if (!response.ok) return "error";
      return TouchPrdResultSchema.parse(await response.json()).result;
    } catch {
      return "error";
    }
  }
  return (cardId, number) => ({
    onUsed: (what) => count(cardId, what),
    onAddToPrd: async () => {
      const result = await addToPrd(cardId, number);
      void captureAnalyticsEvent("touch_screen_to_prd", { result });
      return result;
    },
    ...(ai && (signedIn || onConnect)
      ? {
          ai: {
            pending: ai.requests.pendingEdits(cardId).map((request) => ({
              partId: request.partId,
              ...(request.status === "waiting"
                ? { cancel: () => ai.requests.cancel(request.id) }
                : {}),
            })),
            last: ai.requests.lastEdit(cardId),
            url: ai.listening
              ? null
              : claudeStartUrl(t("ai.prompt", { roomId: originRoomId ?? "" })),
            ...(signedIn ? {} : { onConnect }),
            ask: (partId, message) =>
              ai.requests.ask({ kind: "touch-edit", cardId, partId, message }),
          },
        }
      : {}),
  });
}
