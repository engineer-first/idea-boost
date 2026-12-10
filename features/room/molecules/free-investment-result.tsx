"use client";

// フリーボードの発表ごとの投資（ADR 0049）の結果。発表を閉じた後も、次の発表を始めるまで右上から見返せる。
// 出すのは案（発表の番）ごとの合計だけ。誰が誰にいくら入れたかは、届かないので出しようがない。
// 結果で自動では決めない。見て「決定する」で人が選ぶ。
import { Coins } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { FreeInvestmentResult } from "@/contracts/free-investment";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { MemberAvatar } from "@/features/room-members";

export type FreeInvestmentResultPanelProps = {
  result: FreeInvestmentResult;
  /** 今いる参加者。顔と今の名前を引き、いない人は「抜けた人」と出す。 */
  members: readonly ProtocolMember[];
  /** 自分の画面から片付ける（結果そのものは次の発表まで残る）。 */
  onDismiss: () => void;
};

export function FreeInvestmentResultPanel({
  result,
  members,
  onDismiss,
}: FreeInvestmentResultPanelProps) {
  const t = useTranslations("app.freeInvestment");
  const tp = useTranslations("app.freePresentation");
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const memberOf = (userId: string) =>
    members.find((member) => member.userId === userId);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0 gap-1.5 rounded-lg border-border bg-primary-soft px-2 text-sm font-bold text-primary-strong hover:border-primary hover:bg-primary-soft max-[639px]:w-10 max-[639px]:px-0"
          aria-label={t("resultTrigger")}
          data-testid="free-investment-result-trigger"
        >
          <Coins aria-hidden="true" />
          <span aria-hidden="true" className="max-[639px]:hidden">
            {t("resultTrigger")}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={16}
        role="dialog"
        aria-labelledby={titleId}
        className="flex max-h-[calc(100dvh-2rem)] w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 overflow-y-auto"
      >
        <div>
          <p id={titleId} className="text-base font-semibold">
            {t("resultTrigger")}
          </p>
          <p className="text-sm text-muted-foreground">{t("resultNote")}</p>
        </div>
        {result.totals.length === 0 ? (
          <p className="text-sm">{t("resultEmpty")}</p>
        ) : (
          <ol className="flex flex-col">
            {result.totals.map((total) => {
              const member = memberOf(total.presenterUserId);
              const name = member?.name || total.name || tp("formerMember");
              return (
                <li
                  key={total.turnIndex}
                  className="flex min-h-11 items-center gap-2 px-1.5 text-base"
                >
                  <span className="w-5 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
                    {total.turnIndex + 1}
                  </span>
                  <MemberAvatar
                    name={name}
                    avatarId={member?.avatarId}
                    color={member?.color ?? "yellow"}
                    size={28}
                  />
                  <span className="min-w-0 flex-1 break-words">{name}</span>
                  <span className="shrink-0 font-bold text-primary-strong tabular-nums">
                    {t("amount", { amount: String(total.amount) })}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div className="flex border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setOpen(false);
              onDismiss();
            }}
          >
            {t("resultDismiss")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
