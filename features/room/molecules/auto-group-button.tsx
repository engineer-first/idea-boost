"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { AutoGroupingStatus } from "@/contracts/auto-grouping";

export type AutoGroupButtonProps = {
  status: AutoGroupingStatus;
  reason: "disabled" | "limit" | null;
  pending: boolean;
  connected: boolean;
  onApply: () => void;
};

// 整理のステップの下中央に置く「AI でグループ分け」。準備中でも押せて、押すと
// 準備ができしだい RoomDO が並べる。状態は文言を変えず、アイコンと説明で伝える。
export function AutoGroupButton({
  status,
  reason,
  pending,
  connected,
  onApply,
}: AutoGroupButtonProps) {
  const t = useTranslations("app.autoGrouping");
  const descriptionId = useId();
  const unavailable = status === "unavailable";
  const busy = pending || status === "computing";
  const description = !connected
    ? t("offline")
    : pending
      ? t("pending")
      : unavailable
        ? t(reason === "limit" ? "limit" : "disabled")
        : t(status);
  return (
    // 枠は置き場所（下部中央の進行バー）が持つ。ここはボタンと説明だけにする。
    <>
      {/* AI が手伝う操作だと一目で分かるよう、紫から主色の青へのグラデーションの面にする（DESIGN.md の `ai`）。
         押せない間は Button の既定どおり白地・破線枠にもどす。 */}
      <Button
        type="button"
        className="h-11 bg-linear-to-r from-ai to-primary px-4 text-sm font-bold text-primary-foreground hover:to-primary-strong disabled:bg-none"
        disabled={pending || unavailable || !connected}
        aria-busy={pending}
        aria-describedby={descriptionId}
        title={description}
        onClick={onApply}
      >
        {busy ? (
          <LoaderCircle
            aria-hidden="true"
            data-testid="auto-group-spinner"
            className="motion-safe:animate-spin"
          />
        ) : (
          <Sparkles aria-hidden="true" />
        )}
        {t("label")}
      </Button>
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
    </>
  );
}
