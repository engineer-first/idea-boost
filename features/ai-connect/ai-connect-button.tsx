"use client";

import { Plug } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type AiConnectEntry, useAiConnect } from "./ai-connect-provider";

export type AiConnectButtonProps = {
  from: AiConnectEntry;
  /**
   * header：共通ヘッダーの右上。隣のユーザーメニューとそろえて枠を持たない。
   * hud：盤面の右上の道具の並び（高さ 40px、狭い幅では「AI」だけ）。
   * inline：成果画面などの本文の中。
   */
  variant?: "header" | "hud" | "inline";
  className?: string;
};

/**
 * 「自分の AI をつなぐ」の入口。どの画面でも同じアイコンと言葉にする。
 * AI の機能なのでアイコンだけにせず、言葉を添える。開くダイアログは AiConnectProvider が持つ。
 * 名前は中身から作り、音声操作で見えている文字を言えば押せるようにする（「AI」だけの幅でも、読み上げは短い言葉のまま）。
 */
export function AiConnectButton({
  from,
  variant = "header",
  className,
}: AiConnectButtonProps) {
  const t = useTranslations("app.aiConnect.entry");
  const connect = useAiConnect();
  if (!connect) return null;
  const label = t("label");
  return (
    <Button
      type="button"
      variant={variant === "inline" ? "outline" : "ghost"}
      className={cn(
        variant === "hud"
          ? "h-10 shrink-0 gap-1.5 px-2 text-sm"
          : "min-h-11 gap-2 px-3",
        className,
      )}
      aria-haspopup="dialog"
      data-testid="ai-connect-entry"
      onClick={() => connect.open(from)}
    >
      <Plug aria-hidden="true" />
      {variant === "hud" ? (
        <>
          <span className="max-[639px]:sr-only">{t("short")}</span>
          <span className="min-[640px]:hidden" aria-hidden="true">
            {t("narrow")}
          </span>
        </>
      ) : variant === "header" ? (
        <>
          <span className="max-[479px]:hidden">{label}</span>
          <span className="min-[480px]:hidden">{t("short")}</span>
        </>
      ) : (
        label
      )}
    </Button>
  );
}
