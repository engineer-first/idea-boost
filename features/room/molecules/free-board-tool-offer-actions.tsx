"use client";

import { Pencil, Timer, Vote, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { FreeBoardToolOffer } from "../logic/free-board-tool-offer";

const ICONS = { write: Pencil, vote: Vote, timer: Timer } as const;

/** キャラが道具を差し出すときの一言。差し出さないときは null。 */
export function useFreeBoardToolOfferMessage(
  offer: FreeBoardToolOffer | null,
  noteCount: number,
): string | null {
  const t = useTranslations("app.freeBoardOffer");
  if (!offer) return null;
  return offer === "vote" ? t("vote", { count: noteCount }) : t(offer);
}

export type FreeBoardToolOfferActionsProps = {
  offer: FreeBoardToolOffer;
  /** 道具を押したとき。道具を開くところまでで、案を出す・選ぶのは人。 */
  onTake: (offer: FreeBoardToolOffer) => void;
  onClose: () => void;
};

// フリーボードで、キャラ（BoardCharacter）の吹き出しに添える「次の道具」のボタンと閉じるボタン。
// 一言と吹き出しの形・置き場所はキャラのものをそのまま使う。
export function FreeBoardToolOfferActions({
  offer,
  onTake,
  onClose,
}: FreeBoardToolOfferActionsProps) {
  const t = useTranslations("app.freeBoardOffer");
  const Icon = ICONS[offer];
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        size="sm"
        onClick={() => onTake(offer)}
        data-testid="free-board-tool-offer-take"
      >
        <Icon aria-hidden="true" />
        {t(`${offer}Action`)}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground"
        aria-label={t("close")}
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
