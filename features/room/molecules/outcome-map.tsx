"use client";

import { ChevronDown, ChevronRight, Copy, LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { StickyNote } from "@/features/notes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";
import {
  formatOutcomeMapMarkdown,
  type OutcomeMapAlternativesState,
  type OutcomeMapLevel,
} from "../logic/outcome-map";
import { OUTCOME_NOTE_COLORS } from "../logic/outcome-note-colors";
import type { RoomOutcome } from "../logic/outcome-text";
import styles from "./outcome-map.module.css";

export type { OutcomeMapAlternativesState } from "../logic/outcome-map";

export type OutcomeMapProps = {
  outcome: RoomOutcome;
  /** 決める場面の記録から、ほかに出た案を枝として広げられるとき渡す。無ければ決めた物だけを描く。 */
  alternatives?: OutcomeMapAlternativesState;
};

/**
 * 成果画面のまとめマップ。採用したアイデアへ至る、決めた課題 → 問いを付箋でつないで描き、
 * 段ごとに「ほかに出た案」の枝を広げ・たためる。アイデアの本文は上の主役の札で見せるので繰り返さない。AI は使わず、すでにある結びつきから描く。
 */
export function OutcomeMap({ outcome, alternatives }: OutcomeMapProps) {
  const t = useTranslations("app.outcomeMap");
  const locale = useLocale() === "en" ? "en" : "ja";
  const headingId = useId();
  const [open, setOpen] = useState<ReadonlySet<OutcomeMapLevel>>(new Set());
  const [copy, setCopy] = useState<"idle" | "pending" | "copied" | "failed">(
    "idle",
  );
  const loaded =
    alternatives?.status === "loaded" ? (alternatives.data ?? null) : null;
  // 読み終えて案が無い（記録が無い）段は、枝を出さない。
  const hasBranch = (level: OutcomeMapLevel) =>
    alternatives !== undefined &&
    !(alternatives.status === "loaded" && !loaded?.[level]?.length);
  const levels = (["issue", "hmw", "idea"] as const).filter((level) =>
    level === "idea" ? hasBranch(level) : outcome[level] !== null,
  );
  const markdown = formatOutcomeMapMarkdown(outcome, loaded, locale);

  // 見たことを 1 度だけ数える。画面に入ったときに送り、本文は送らない。
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void captureAnalyticsEvent("outcome_map_viewed", {});
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  // ほかに出た案は、まとめマップが見えたら読んでおく。
  // 案の無い段に、押しても何も増えない枝を置かないため。
  const loadAlternatives =
    alternatives?.status === "idle" ? alternatives.onLoad : null;
  useEffect(() => {
    if (!loadAlternatives) return;
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      loadAlternatives();
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [loadAlternatives]);

  function toggle(level: OutcomeMapLevel) {
    const opening = !open.has(level);
    setOpen((current) => {
      const next = new Set(current);
      if (opening) next.add(level);
      else next.delete(level);
      return next;
    });
    if (!opening || !alternatives) return;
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
      aria-labelledby={headingId}
      className={styles.map}
    >
      <div className={styles.header}>
        <h2
          id={headingId}
          className={cn(styles.title, levels.length === 0 && "sr-only")}
        >
          {t("title")}
        </h2>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={copy === "pending"}
          onClick={() => void copyMarkdown()}
        >
          <Copy aria-hidden="true" />
          {t("copyMarkdown")}
        </Button>
      </div>
      {levels.length > 0 ? (
        <ol className={styles.levels}>
          {levels.map((level) => {
            const expanded = open.has(level);
            const branchId = `${headingId}-${level}`;
            const others = loaded?.[level] ?? null;
            return (
              <li key={level} className={styles.level} data-level={level}>
                {level === "idea" ? null : (
                  <StickyNote
                    noteId={`outcome-${level}`}
                    color={OUTCOME_NOTE_COLORS[level]}
                    decisionPresentation="reference"
                    style={{ width: "100%", height: "auto" }}
                  >
                    <div className={styles.note}>
                      <h3>{t(`decided.${level}`)}</h3>
                      <p>{outcome[level]}</p>
                    </div>
                  </StickyNote>
                )}
                {alternatives && hasBranch(level) ? (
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
      ) : null}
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
