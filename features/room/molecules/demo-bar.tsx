"use client";

import { ArrowRight, QrCode, StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { DemoAction } from "../logic/demo-step";
import { DemoInviteQr } from "./demo-invite-qr";

export type DemoBarProps = {
  // 進行役が次に押すこと。来た人の画面と、押すことが無いときは null。
  action: DemoAction | null;
  disabled: boolean;
  onAction: (action: DemoAction) => void;
  // 進行役の画面だけに出す、参加の QR。
  inviteUrl?: string;
};

// 展示のデモの帯。盤面の上に置き、見本だと全員に分かるようにする。
// 進行役には、同じ位置のボタン 1 つで最後まで進められるようにする。
export function DemoBar({
  action,
  disabled,
  onAction,
  inviteUrl,
}: DemoBarProps) {
  const t = useTranslations("app.demoRoom");
  return (
    <section
      aria-label={t("barLabel")}
      // スマホ縦は画面のいちばん上にタイマーの帯が固定で出るので、その高さを空ける。
      className="flex shrink-0 items-center justify-end gap-3 border-b border-border bg-card px-3 py-1 max-[639px]:h-[var(--demo-bar-height)] max-[639px]:pt-9"
    >
      <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
        {t("badge")}
      </span>
      <div className="flex items-center gap-2">
        {inviteUrl ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11"
                aria-label={t("openQr")}
              >
                <QrCode aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              aria-label={t("openQr")}
              className="w-[min(20rem,calc(100vw-2rem))]"
            >
              <DemoInviteQr inviteUrl={inviteUrl} />
            </PopoverContent>
          </Popover>
        ) : null}
        {action ? (
          <Button
            type="button"
            className="h-11 min-w-40 px-5 text-base"
            disabled={disabled}
            onClick={() => onAction(action)}
            data-testid="demo-action"
            data-action={action}
          >
            {action === "fill" ? <StickyNote aria-hidden="true" /> : null}
            {t(`actions.${action}`)}
            {action === "fill" ? null : <ArrowRight aria-hidden="true" />}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
