"use client";

import { Pencil, Timer, Vote, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { FreeBoardToolOffer } from "../logic/free-board-tool-offer";
import styles from "./board-character.module.css";

export type FreeBoardToolOfferBubbleProps = {
  /** 差し出す道具。null のときは何も出さない。 */
  offer: FreeBoardToolOffer | null;
  /** 盤面の中身のある付箋の数。投票を差し出す一言に使う。 */
  noteCount: number;
  /** 道具を押したとき。道具を開くところまでで、案を出す・選ぶのは人。 */
  onTake: (offer: FreeBoardToolOffer) => void;
  onClose: () => void;
};

const ICONS = { write: Pencil, vote: Vote, timer: Timer } as const;

// フリーボードで、キャラが盤面の様子に合う「次の道具」を 1 つ差し出す吹き出し。
// 盤面のキャラ（BoardCharacter）と同じ絵と吹き出しの形にし、道具のボタンと閉じるボタンだけを足す。
export function FreeBoardToolOfferBubble({
  offer,
  noteCount,
  onTake,
  onClose,
}: FreeBoardToolOfferBubbleProps) {
  const t = useTranslations("app.freeBoardOffer");
  const message = offer
    ? offer === "vote"
      ? t("vote", { count: noteCount })
      : t(offer)
    : null;
  const Icon = offer ? ICONS[offer] : null;
  return (
    <>
      {/* 読み上げソフトは既存の枠の中身の変化を読むため、枠は常に置いておく。 */}
      <p role="status" className="sr-only">
        {message ?? ""}
      </p>
      {offer && Icon ? (
        <div
          key={offer}
          className="relative flex flex-col items-start gap-1"
          data-testid="free-board-tool-offer"
        >
          <div
            className={`${styles.bubble} pointer-events-auto absolute top-1 left-full ml-1.5 flex w-max max-w-[22rem] flex-col items-start gap-2 rounded-2xl rounded-tl-sm border bg-background px-3.5 py-2.5 text-sm leading-snug text-foreground shadow-[0_8px_20px_rgb(0_0_0/0.05)]`}
          >
            <div className="flex items-start gap-2">
              <span aria-hidden="true">{message}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mt-1 -mr-2 size-7 shrink-0 text-muted-foreground"
                aria-label={t("close")}
                onClick={onClose}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => onTake(offer)}
              data-testid="free-board-tool-offer-take"
            >
              <Icon aria-hidden="true" />
              {t(`${offer}Action`)}
            </Button>
          </div>
          <Image
            src="/room/teacher.webp"
            width={118}
            height={139}
            alt=""
            aria-hidden="true"
            className={`${styles.teacher} h-auto w-12 origin-bottom sm:w-14`}
            draggable={false}
          />
        </div>
      ) : null}
    </>
  );
}
