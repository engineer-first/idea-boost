"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";

export type BoardFailureNoticeProps = {
  message: string;
  onDismiss: () => void;
  className?: string;
  // info は失敗ではない案内。赤くせず、読み上げも割り込まない。
  tone?: "failure" | "info";
};

// 本人が知って直す必要のある失敗（保存できない・上限）を、直るか閉じるまで出し続ける帯。
// 行き違いの断りはここに出さない（room-board が黙って捨てる）。
export function BoardFailureNotice({
  message,
  onDismiss,
  className,
  tone = "failure",
}: BoardFailureNoticeProps) {
  const t = useTranslations("app.common");
  return (
    <div
      role={tone === "info" ? "status" : "alert"}
      data-testid="board-failure-notice"
      className={`flex items-start gap-2 ${className ?? ""}`}
    >
      <p
        className={`min-w-0 flex-1 text-sm ${tone === "info" ? "text-foreground" : "text-danger-text"}`}
      >
        {message}
      </p>
      <button
        type="button"
        aria-label={t("close")}
        onClick={onDismiss}
        className="-my-1 -mr-2 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
