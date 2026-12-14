"use client";

import { ChevronDown, ChevronRight, Copy, LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  formatOutcomeMapMarkdown,
  type OutcomeMapAlternativesState,
  type OutcomeMapLevel,
} from "../logic/outcome-map";
import type { RoomOutcome } from "../logic/outcome-text";
import styles from "./outcome-map.module.css";

export type { OutcomeMapAlternativesState } from "../logic/outcome-map";

export type OutcomeMapProps = {
  outcome: RoomOutcome;
  /** 決める場面の記録から、ほかに出た案を枝として広げられるとき渡す。無ければ決めた物だけを描く。 */
  alternatives?: OutcomeMapAlternativesState;
  /**
   * board は続きのキャンバスの札の中に出す。見出しは札が持ち、説明とコピーは出さず、
   * 見たことも数えない（成果の画面で見たことと混ぜない）。
   */
  variant?: "page" | "board";
};

/**
 * 成果画面のまとめマップ。決めた課題 → 問い → アイデアを 1 枚の木で描き、
 * 段ごとに「ほかに出た案」の枝を広げ・たためる。AI は使わず、すでにある結びつきから描く。
 */
export function OutcomeMap({
  outcome,
  alternatives,
  variant = "page",
}: OutcomeMapProps) {
  const onPage = variant === "page";
  const t = useTranslations("app.outcomeMap");
  const locale = useLocale() === "en" ? "en" : "ja";
  const headingId = useId();
  const levels = (["issue", "hmw", "idea"] as const).filter(
    (level) => level === "idea" || outcome[level] !== null,
  );
  const [open, setOpen] = useState<ReadonlySet<OutcomeMapLevel>>(new Set());
  const [copy, setCopy] = useState<"idle" | "pending" | "copied" | "failed">(
    "idle",
  );
  const loaded =
    alternatives?.status === "loaded" ? (alternatives.data ?? null) : null;
  const markdown = formatOutcomeMapMarkdown(outcome, loaded, locale);

  // 見たことを 1 度だけ数える。画面に入ったときに送り、本文は送らない。
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    if (!onPage || !section || typeof IntersectionObserver !== "function")
      return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void captureAnalyticsEvent("outcome_map_viewed", {});
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [onPage]);

  // ほかに出た案は、まとめマップが見えたら読んでおく（盤面では描いたとき）。
  // 案の無い段に、押しても何も増えない枝を置かないため。
  const loadAlternatives =
    alternatives?.status === "idle" ? alternatives.onLoad : null;
  useEffect(() => {
    if (!loadAlternatives) return;
    if (!onPage) {
      loadAlternatives();
      return;
    }
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      loadAlternatives();
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [loadAlternatives, onPage]);

  function toggle(level: OutcomeMapLevel) {
    const opening = !open.has(level);
    setOpen((current) => {
      const next = new Set(current);
      if (opening) next.add(level);
      else next.delete(level);
      return next;
    });
    if (!opening || !alternatives) return;
    if (onPage)
      void captureAnalyticsEvent("outcome_map_branch_opened", { level });
    if (alternatives.status === "idle" || alternatives.status === "failed")
      alternatives.onLoad();
  }

  async function copyMarkdown() {
    setCopy("pending");
    try {
      await navigator.clipboard.writeText(markdown);
      setCopy("copied");
      void captureAnalyticsEvent("outcome_map_copied", { format: "markdown" });
    } catch {
      setCopy("failed");
    }
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby={onPage ? headingId : undefined}
      className={onPage ? styles.map : styles.board}
    >
      {onPage ? (
        <>
          <div className={styles.header}>
            <h2 id={headingId} className={styles.title}>
              {t("title")}
            </h2>
            <Button
              type="button"
              variant="outline"
              // 淡い面の上の白いボタン。枠は付けず、ホバーは淡い面より少し濃くして溶けないようにする。
              className="min-h-11 border-transparent hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_6%)]"
              disabled={copy === "pending"}
              onClick={() => void copyMarkdown()}
            >
              <Copy aria-hidden="true" />
              {t("copyMarkdown")}
            </Button>
          </div>
          <p className={styles.lead}>{t("lead")}</p>
        </>
      ) : null}
      <ol className={styles.levels}>
        {levels.map((level) => {
          const expanded = open.has(level);
          const branchId = `${headingId}-${level}`;
          const others = loaded?.[level] ?? null;
          return (
            <li key={level} className={styles.level}>
              <p className={styles.levelLabel}>{t(`decided.${level}`)}</p>
              <p className={styles.node}>{outcome[level]}</p>
              {/* 読み終えて案が無い（記録が無い）段は、枝を出さない。 */}
              {alternatives &&
              !(
                alternatives.status === "loaded" &&
                (others === null || others.length === 0)
              ) ? (
                <div className={styles.branch}>
                  <button
                    type="button"
                    className={styles.branchToggle}
                    aria-expanded={expanded}
                    aria-controls={expanded ? branchId : undefined}
                    onClick={() => toggle(level)}
                  >
                    {expanded ? (
                      <ChevronDown aria-hidden="true" />
                    ) : (
                      <ChevronRight aria-hidden="true" />
                    )}
                    {t(`others.${level}`)}
                    {others ? (
                      <>
                        <span aria-hidden="true" className={styles.count}>
                          {others.length}
                        </span>
                        <span className="sr-only">
                          {t("count", { count: others.length })}
                        </span>
                      </>
                    ) : null}
                  </button>
                  {expanded ? (
                    <div id={branchId}>
                      {alternatives.status === "loading" ||
                      alternatives.status === "idle" ? (
                        <p role="status" className={styles.branchNote}>
                          <LoaderCircle
                            aria-hidden="true"
                            className="size-4 motion-safe:animate-spin"
                          />
                          <span className="sr-only">{t("loading")}</span>
                        </p>
                      ) : alternatives.status === "failed" ? (
                        <div className={styles.branchNote}>
                          <p role="alert">{t("loadFailed")}</p>
                          <Button
                            type="button"
                            variant="link"
                            className="h-auto min-h-11 px-0"
                            onClick={alternatives.onLoad}
                          >
                            {t("retry")}
                          </Button>
                        </div>
                      ) : !others ? null : (
                        <ul
                          aria-label={t(`others.${level}`)}
                          className={styles.others}
                        >
                          {others.map((other) => (
                            <li key={other} className={styles.other}>
                              {other}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {copy === "copied" ? (
        <p role="status" className={styles.copyNote}>
          {t("copied")}
        </p>
      ) : null}
      {copy === "failed" ? (
        <div className={styles.copyNote}>
          <p role="alert">{t("copyFailed")}</p>
          <textarea
            readOnly
            aria-label={t("markdownLabel")}
            className="mt-2 h-40 w-full rounded-md border p-3 text-base"
            value={markdown}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
    </section>
  );
}
