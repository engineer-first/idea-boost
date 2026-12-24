"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DEMO_THEME_IDS, type DemoThemeId } from "@/contracts/demo-theme-id";

export type DemoThemePickerProps = {
  pending: boolean;
  message?: string;
  onPick: (theme: DemoThemeId) => void;
};

export function DemoThemePicker({
  pending,
  message,
  onPick,
}: DemoThemePickerProps) {
  const t = useTranslations("app.demoRoom");
  const [picked, setPicked] = useState<DemoThemeId | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {DEMO_THEME_IDS.map((theme) => (
          <li key={theme}>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-16 w-full justify-between px-5 py-4 text-left text-base font-bold whitespace-normal"
              disabled={pending}
              onClick={() => {
                setPicked(theme);
                onPick(theme);
              }}
            >
              {t(`themes.${theme}`)}
              {pending && picked === theme ? (
                <Loader2
                  aria-label={t("starting")}
                  className="animate-spin motion-reduce:animate-none"
                />
              ) : (
                <ArrowRight aria-hidden="true" />
              )}
            </Button>
          </li>
        ))}
      </ul>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
