"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

export type HomeNoticeProps = {
  message: string;
};

// ルームから戻ったホームで、戻った理由を一度だけ伝える案内（ほかの参加者に外された）。
// 再読み込みや「戻る」で出し直さないよう、表示したら URL の notice を外す。
export function HomeNotice({ message }: HomeNoticeProps) {
  const t = useTranslations("app.common");
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("notice")) return;
    url.searchParams.delete("notice");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  if (!open) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2 self-start rounded-full border border-border bg-background py-1 pr-2 pl-4"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">{message}</p>
      <button
        type="button"
        aria-label={t("close")}
        onClick={() => setOpen(false)}
        className="-my-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
