"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { AutoGroupingStatus } from "@/contracts/auto-grouping";
import { AiNoTrainingNote } from "./ai-no-training-note";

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
      {/* DESIGN.md の AI の操作（`ai`・`button-ai`） */}
      <Button
        type="button"
        className="h-11 bg-linear-to-r from-ai to-primary px-4 text-sm font-bold text-primary-foreground hover:brightness-90 disabled:bg-none"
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
      {/* AI を使わない環境では、AI に送らないので添えない。 */}
      {unavailable && reason === "disabled" ? null : (
        <AiNoTrainingNote compact className="px-1 max-[639px]:justify-center" />
      )}
    </>
  );
}
