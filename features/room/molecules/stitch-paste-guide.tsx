"use client";

import { ClipboardPaste, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export type StitchPasteGuideProps = {
  /** 右の依頼文の欄が開いている。PC では欄を避けて、見えている盤面の真ん中に寄せる。 */
  panelOpen?: boolean;
  onDismiss: () => void;
};

/**
 * Stitch を開いた後、戻ってきた盤面に出す「貼る場所」。貼るのは盤面のどこでも ⌘V で済むので、
 * 枠は案内だけにして盤面の操作を止めない（閉じるボタンだけ押せる）。
 */
export function StitchPasteGuide({
  panelOpen = false,
  onDismiss,
}: StitchPasteGuideProps) {
  const t = useTranslations("app.stitchPrompt");
  return (
    // 盤面の真ん中には決めた札があるので、上の端に寄せて札を隠さない。
    <div
      className={`pointer-events-none fixed inset-x-0 top-24 z-30 flex justify-center px-6 ${
        panelOpen ? "min-[640px]:right-[416px]" : ""
      }`}
    >
      <div
        role="status"
        className="relative flex w-full max-w-lg flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-primary bg-background/95 px-10 py-5 text-center shadow-tool"
      >
        <ClipboardPaste aria-hidden="true" className="size-6 text-primary" />
        <p className="text-base font-bold text-foreground">{t("pasteHere")}</p>
        <p className="text-sm text-muted-foreground">{t("captureKeys")}</p>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="pointer-events-auto absolute top-2 right-2"
          aria-label={t("closePasteGuide")}
          onClick={onDismiss}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
