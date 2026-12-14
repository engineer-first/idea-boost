"use client";

// ヘッダーの「コードで参加」。押すと招待コードの入力を開き、参加の動きは LandingCodeEntry のまま使う。
// 1 画面目を付箋の入力に空けるため、招待コードはヘッダーへ移した。
import { useEffect, useId, useRef, useState } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingLinkClass } from "../logic/landing-styles";
import styles from "./landing.module.css";
import { LandingCodeEntry } from "./landing-code-entry";

export type LandingHeaderCodeEntryProps = {
  locale?: AppLocale;
  // 招待ページへの遷移。テスト・Storybook で差し替える。
  navigate?: (href: string) => void;
  // Storybook で開いた形を見せる。
  defaultOpen?: boolean;
};

export function LandingHeaderCodeEntry({
  locale = "ja",
  navigate,
  defaultOpen = false,
}: LandingHeaderCodeEntryProps) {
  const { landingCopy: copy } = getLandingContent(locale);
  const panelId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    function closeOutside(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={styles.headerCode}>
      <button
        ref={toggleRef}
        type="button"
        className={`${landingLinkClass} cursor-pointer max-sm:text-sm`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        {copy.codeEntry.open}
      </button>
      {open && (
        <div id={panelId} className={styles.headerCodePanel}>
          <LandingCodeEntry locale={locale} navigate={navigate} />
        </div>
      )}
    </div>
  );
}
