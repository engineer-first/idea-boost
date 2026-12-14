"use client";
import { useTranslations } from "next-intl";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import type { FeedbackControls } from "./use-feedback";
export function FeedbackPrompt({
  feedback,
  returnFocusRef,
}: {
  feedback: FeedbackControls;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslations("app.feedbackPrompt");
  if (!feedback.promptVisible) return null;
  return (
    <aside
      aria-label={t("label")}
      className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
    >
      <p role="status" className="mr-auto text-base">
        {t("message")}
      </p>
      <Button
        variant="secondary"
        onClick={() => feedback.open("app", returnFocusRef?.current)}
      >
        {t("open")}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          feedback.dismissPrompt();
          returnFocusRef?.current?.focus();
        }}
      >
        {t("dismiss")}
      </Button>
    </aside>
  );
}
