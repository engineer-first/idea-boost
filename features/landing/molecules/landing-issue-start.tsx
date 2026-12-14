"use client";

// LP の 1 画面目の付箋。書いた困りごとをホームのテーマ欄へ引き継ぎ（sessionStorage の控え。URL には載せない）、
// いつもの始め方（ログイン → ホーム）へ進む。空のまま押したら、引き継がずに普通に始める。
// LP は App Router の外（テスト・Storybook）でも描画されるため router に依存せず、通常の画面遷移で進む。
import { useEffect, useState } from "react";
import { ROOM_CREATION_NAME_MAX } from "@/contracts/room-name-limit";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { analyticsPageOf } from "@/lib/analytics/cta-clicks";
import type { AppLocale } from "@/lib/i18n/locale";
import { saveHomeThemeDraft } from "@/lib/room-client/home-theme-draft";
import { getLandingContent } from "../logic/landing-content";
import type { LandingEntry } from "../logic/landing-entry";
import { landingCtaClass } from "../logic/landing-styles";
import styles from "./landing.module.css";

function assignLocation(href: string): void {
  window.location.assign(href);
}

export type LandingIssueStartProps = {
  entry: LandingEntry;
  locale?: AppLocale;
  // 始め方への遷移。テスト・Storybook で差し替える。
  navigate?: (href: string) => void;
};

export function LandingIssueStart({
  entry,
  locale = "ja",
  navigate = assignLocation,
}: LandingIssueStartProps) {
  const { landingCopy: copy, landingMoodPrompt } = getLandingContent(locale);
  const [issue, setIssue] = useState("");
  const [moving, setMoving] = useState(false);

  // 戻るでページが bfcache から復元されると押せないまま残るため、押せる状態へ戻す。
  useEffect(() => {
    function resetOnRestore(event: PageTransitionEvent): void {
      if (event.persisted) setMoving(false);
    }
    window.addEventListener("pageshow", resetOnRestore);
    return () => window.removeEventListener("pageshow", resetOnRestore);
  }, []);

  function start(): void {
    if (moving) return;
    const written = issue.trim();
    saveHomeThemeDraft(written, written ? "landing" : null);
    // 書いて始めたかだけを数える。困りごとの文は送らない。
    void captureAnalyticsEvent("cta_clicked", {
      cta: written ? "hero-issue" : "hero",
      ...analyticsPageOf(window.location.pathname),
    });
    setMoving(true);
    navigate(entry.href);
  }

  return (
    <form
      className={styles.issueNote}
      onSubmit={(event) => {
        event.preventDefault();
        start();
      }}
    >
      <textarea
        name="issue"
        className={styles.issueInput}
        value={issue}
        onChange={(event) => setIssue(event.target.value.replace(/\n/g, ""))}
        onKeyDown={(event) => {
          // 付箋は 1 行の題なので、Enter は改行せずに始める。変換の確定の Enter では始めない。
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          start();
        }}
        aria-label={landingMoodPrompt}
        placeholder={landingMoodPrompt}
        maxLength={ROOM_CREATION_NAME_MAX}
        rows={2}
        autoComplete="off"
        enterKeyHint="go"
      />
      <button
        type="submit"
        className={`${landingCtaClass} ${styles.issueSubmit}`}
        aria-disabled={moving || undefined}
      >
        {copy.issueStart.submit}
      </button>
    </form>
  );
}
