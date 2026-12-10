"use client";

import { Share2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  type ReactNode,
  type Ref,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import type { NextStep } from "@/contracts/outcome-follow-through";
import { StickyNote } from "@/features/notes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { formatStepDue } from "../logic/follow-through";
import { createOutcomePng } from "../logic/outcome-png";
import { formatOutcomeText, type RoomOutcome } from "../logic/outcome-text";
import { OutcomeMap, type OutcomeMapAlternativesState } from "./outcome-map";
import styles from "./room-outcome.module.css";
import { ShareCardDialog } from "./share-card-dialog";

export type RoomOutcomeViewProps = {
  outcome: RoomOutcome | null;
  connected?: boolean;
  authorized?: boolean;
  children?: ReactNode;
  /** AI で調べる・ほかの AI に渡す道具。文書の下の折りたたみに入れる。 */
  reflection?: ReactNode;
  /** ② モックアップを作る段。 */
  mockup?: ReactNode;
  /** ③ AI と PRD を作る段（カードを組み立てるキャンバスへの入口）。 */
  canvas?: ReactNode;
  /** ④ 文書の段。成果から書き起こす PRD。 */
  prd?: ReactNode;
  /** 決めた後の「次の一歩」。文書の下の折りたたみに入れる。 */
  followThrough?: ReactNode;
  /** まとめマップで、ほかに出た案の枝を広げられるとき渡す（過去の成果）。 */
  mapAlternatives?: OutcomeMapAlternativesState;
  /** 決めた次の一歩。「テキストを保存」「成果をコピー」の文の「次に試すこと」に入れる。 */
  nextSteps?: readonly NextStep[];
  additionalNavigation?: ReactNode;
  recordInfo?: ReactNode;
  footer?: ReactNode;
  onBackToBoard?: () => void;
  onOpenFeedback?: () => void;
  feedbackButtonRef?: Ref<HTMLButtonElement>;
  onExportSuccess?: () => void;
  onExportFailure?: () => void;
  feedbackPrompt?: ReactNode;
  /** 見出しの右に置く道具（盤面から来た成果画面の「自分の AI をつなぐ」）。 */
  headerAction?: ReactNode;
};

/** 成果画面の段をアドレスで指す（例: ?step=prd）。ログインから戻る先に使う。 */
export const OUTCOME_STEP_PARAM = "step";
/** 文書の下の「次の一歩と検証の道具」を開いたかを、このブラウザに覚えておく。 */
const TOOLS_OPEN_KEY = "ib:outcome-tools-open";

export function RoomOutcomeView({
  outcome,
  connected = false,
  authorized,
  children,
  reflection,
  mockup,
  canvas,
  prd,
  followThrough,
  mapAlternatives,
  nextSteps = [],
  additionalNavigation,
  recordInfo,
  onBackToBoard,
  onOpenFeedback,
  feedbackButtonRef,
  footer,
  onExportSuccess,
  onExportFailure,
  feedbackPrompt,
  headerAction,
}: RoomOutcomeViewProps) {
  const t = useTranslations("app.roomOutcome");
  // 決めていない課題・問い（フリーボードから決めた部屋）は、空の欄を出さない。
  // 課題は淡い赤、問いは淡い水色、採用したアイデアは濃い黄色にして、3 つを色でも見分ける。
  const cards = (
    [
      { label: t("issue"), key: "issue", color: "pink" },
      { label: t("question"), key: "hmw", color: "orange" },
    ] as const
  ).filter(({ key }) => outcome === null || outcome[key] !== null);
  const [pngPending, setPngPending] = useState(false);
  const [pngSaved, setPngSaved] = useState(false);
  const pngSavedTimeout = useRef<number | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [copySucceeded, setCopySucceeded] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [copyPending, setCopyPending] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // 開くたびに番号を進め、ダイアログを作り直して「何も載せない」既定から始める。
  const [shareSession, setShareSession] = useState(0);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const ideaSection = useRef<HTMLElement>(null);
  const mockupSection = useRef<HTMLDivElement>(null);
  const canvasSection = useRef<HTMLDivElement>(null);
  const prdSection = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(TOOLS_OPEN_KEY) === "true")
        setToolsOpen(true);
    } catch {
      // 覚えておけなくても、閉じた状態で出す。
    }
  }, []);
  const arrivedTimer = useRef<number | null>(null);
  const active = useRef(true);
  const exportGeneration = useRef(0);
  const available = authorized ?? connected;
  const exportKey = JSON.stringify([
    available,
    outcome?.issue ?? null,
    outcome?.hmw ?? null,
    outcome?.idea ?? null,
  ]);
  const generationKeyRef = useRef(exportKey);
  useLayoutEffect(() => {
    if (generationKeyRef.current === exportKey) return;

    generationKeyRef.current = exportKey;
    exportGeneration.current += 1;
  }, [exportKey]);
  const previousExportKey = useRef(exportKey);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      onExportFailure?.();
    };
  }, [onExportFailure]);
  useEffect(() => {
    if (previousExportKey.current === exportKey) return;
    previousExportKey.current = exportKey;

    if (pngSavedTimeout.current !== null) {
      window.clearTimeout(pngSavedTimeout.current);
      pngSavedTimeout.current = null;
    }

    setPngSaved(false);
    setCopyPending(false);
    setPngPending(false);
    setCopySucceeded(false);
    setCopyFailed(false);
    setDownloadStarted(false);
    setSaveFailed(false);

    onExportFailure?.();
  }, [exportKey, onExportFailure]);
  useEffect(() => {
    return () => {
      if (pngSavedTimeout.current !== null) {
        window.clearTimeout(pngSavedTimeout.current);
      }
      if (arrivedTimer.current !== null)
        window.clearTimeout(arrivedTimer.current);
    };
  }, []);
  const canExport = available && outcome !== null;
  const locale = useLocale() === "en" ? "en" : "ja";
  // 次の一歩は、成果画面の次の一歩カードと同じ文言（messages）で書く。日付が無いときの促しは入れない。
  const stepT = useTranslations("app.followThrough.steps");
  const nextStepLines = nextSteps.map((step) =>
    stepT("exportLine", {
      intention: step.due
        ? stepT("intention", {
            date: formatStepDue(step.due, locale),
            owner: step.owner,
            action: step.action,
          })
        : stepT("exportIntentionNoDate", {
            owner: step.owner,
            action: step.action,
          }),
      status: stepT(`status.${step.status}`),
    }),
  );
  const outputText = outcome
    ? formatOutcomeText(outcome, new Date(), locale, nextStepLines)
    : "";

  // 道しるべから段へ移る。動きを減らす設定では動かさずに移り、着いた段に目印とフォーカスを付ける。
  function goTo(section: HTMLElement | null) {
    if (!section) return;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
    section.focus({ preventScroll: true });
    if (arrivedTimer.current !== null)
      window.clearTimeout(arrivedTimer.current);
    for (const other of [
      ideaSection.current,
      mockupSection.current,
      canvasSection.current,
      prdSection.current,
    ])
      other?.removeAttribute("data-arrived");
    section.setAttribute("data-arrived", "true");
    arrivedTimer.current = window.setTimeout(() => {
      section.removeAttribute("data-arrived");
      arrivedTimer.current = null;
    }, 1200);
  }
  // 上から ① アイデア → ② モックアップ → ③ AI と PRD → ④ 文書。ある段だけを並べる。
  const steps = [
    { key: "idea", label: t("steps.idea"), ref: ideaSection },
    ...(mockup
      ? [{ key: "mockup", label: t("steps.mockup"), ref: mockupSection }]
      : []),
    ...(canvas
      ? [{ key: "canvas", label: t("steps.canvas"), ref: canvasSection }]
      : []),
    ...(prd ? [{ key: "prd", label: t("steps.prd"), ref: prdSection }] : []),
  ];
  const stepKeys = steps.map((step) => step.key).join(",");
  // ログインから戻ったときなど、アドレスの step の段へ一度だけ移り、印をアドレスから外す。
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const goToRef = useRef(goTo);
  goToRef.current = goTo;
  useEffect(() => {
    const url = new URL(window.location.href);
    const step = url.searchParams.get(OUTCOME_STEP_PARAM);
    if (!step) return;
    url.searchParams.delete(OUTCOME_STEP_PARAM);
    window.history.replaceState(window.history.state, "", url);
    const target = stepsRef.current.find((item) => item.key === step);
    if (!target) return;
    // 開発時の二度呼びでも一度だけ移るよう、取り消さない（2 回目は印が無く何もしない）。
    window.requestAnimationFrame(() => goToRef.current(target.ref.current));
  }, []);
  // 見えている段を道しるべの現在地にする。初めて画面に入った段だけ、下から一度だけ出す。
  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return;
    // 段が増減したら（成果が読み込まれたなど）見張り直す。
    const keys = new Set(stepKeys.split(","));
    const keyOf = new Map<Element, string>();
    for (const step of stepsRef.current)
      if (keys.has(step.key) && step.ref.current)
        keyOf.set(step.ref.current, step.key);
    let first = true;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const key = keyOf.get(entry.target);
          if (key) setCurrent(key);
          if (!entry.target.hasAttribute("data-shown")) {
            entry.target.setAttribute("data-shown", "true");
            // 開いた時点で見えている段は動かさない。
            if (!first) entry.target.setAttribute("data-entering", "true");
          }
        }
        first = false;
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const element of keyOf.keys()) observer.observe(element);
    return () => observer.disconnect();
  }, [stepKeys]);

  function saveText() {
    if (!canExport || copyPending || pngPending) return;
    setCopySucceeded(false);
    setCopyFailed(false);
    let url: string | undefined;
    const anchor = document.createElement("a");
    try {
      const now = new Date();
      const blob = new Blob(
        [`\uFEFF${formatOutcomeText(outcome, now, locale, nextStepLines)}`],
        {
          type: "text/plain;charset=utf-8",
        },
      );
      url = URL.createObjectURL(blob);
      anchor.href = url;
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      anchor.download = `idea-boost-outcome-${localDate}.txt`;
      document.body.append(anchor);
      anchor.click();
      setDownloadStarted(true);
      setSaveFailed(false);
      setCopySucceeded(false);
      setCopyFailed(false);
      onExportSuccess?.();
      void captureAnalyticsEvent("outcome_exported", { format: "text" });
    } catch {
      setDownloadStarted(false);
      setSaveFailed(true);
      onExportFailure?.();
    } finally {
      anchor.remove();
      if (url) {
        const objectUrl = url;
        setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      }
    }
  }

  async function savePng() {
    if (!canExport || copyPending || pngPending || !outcome) return;

    const generation = exportGeneration.current;
    const currentOutcome = { ...outcome };
    const now = new Date();

    setPngPending(true);

    if (pngSavedTimeout.current !== null) {
      window.clearTimeout(pngSavedTimeout.current);
      pngSavedTimeout.current = null;
    }

    setPngSaved(false);

    if (copySucceeded || downloadStarted) {
      onExportFailure?.();
    }

    setCopySucceeded(false);
    setCopyFailed(false);
    setDownloadStarted(false);
    setSaveFailed(false);

    let objectUrl: string | undefined;
    let anchor: HTMLAnchorElement | undefined;

    try {
      // サーバーには送らず、ブラウザ内でCanvasを生成する。
      const blob = await createOutcomePng(currentOutcome, locale);

      // 生成中に画面を離れた・権限が失効した・成果が変わった場合は破棄。
      if (!active.current || generation !== exportGeneration.current) {
        return;
      }

      objectUrl = URL.createObjectURL(blob);
      anchor = document.createElement("a");

      const localDate = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0"),
      ].join("-");

      anchor.href = objectUrl;
      anchor.download = `idea-boost-outcome-${localDate}.png`;

      document.body.append(anchor);
      anchor.click();

      setDownloadStarted(true);
      setSaveFailed(false);
      setPngSaved(true);

      pngSavedTimeout.current = window.setTimeout(() => {
        setPngSaved(false);
        pngSavedTimeout.current = null;
      }, 5000);

      onExportSuccess?.();
      void captureAnalyticsEvent("outcome_exported", { format: "png" });
    } catch (error) {
      console.error("[PNG保存失敗]", error);

      if (!active.current || generation !== exportGeneration.current) {
        return;
      }

      setDownloadStarted(false);
      setSaveFailed(true);
      onExportFailure?.();
    } finally {
      anchor?.remove();

      if (objectUrl) {
        const url = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      }

      if (active.current && generation === exportGeneration.current) {
        setPngPending(false);
      }
    }
  }

  async function copyText() {
    if (!canExport || copyPending || pngPending) return;
    const generation = exportGeneration.current;
    setCopyPending(true);
    if (copySucceeded || downloadStarted) onExportFailure?.();
    setCopySucceeded(false);
    setCopyFailed(false);
    setSaveFailed(false);
    setDownloadStarted(false);
    try {
      await navigator.clipboard.writeText(
        formatOutcomeText(outcome, new Date(), locale, nextStepLines),
      );
      if (!active.current || generation !== exportGeneration.current) return;
      setCopySucceeded(true);
      setCopyFailed(false);
      onExportSuccess?.();
      void captureAnalyticsEvent("outcome_exported", { format: "copy" });
    } catch {
      if (!active.current || generation !== exportGeneration.current) return;
      onExportFailure?.();
      setCopySucceeded(false);
      setCopyFailed(true);
    } finally {
      if (active.current && generation === exportGeneration.current)
        setCopyPending(false);
    }
  }

  return (
    <main className={styles.page} data-testid="room-outcome-view">
      <div className={styles.content}>
        {headerAction ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className={styles.title}>
              {outcome?.solo ? t("titleSolo") : t("title")}
            </h1>
            {headerAction}
          </div>
        ) : (
          <h1 className={styles.title}>
            {outcome?.solo ? t("titleSolo") : t("title")}
          </h1>
        )}
        {steps.length > 1 ? (
          <nav aria-label={t("steps.nav")} className={styles.steps}>
            <ol>
              {steps.map((step, index) => (
                <li key={step.key}>
                  <button
                    type="button"
                    className={styles.step}
                    aria-current={current === step.key ? "step" : undefined}
                    onClick={() => goTo(step.ref.current)}
                  >
                    <span aria-hidden="true" className={styles.stepNumber}>
                      {index + 1}
                    </span>
                    {step.label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        {!available || !outcome ? (
          <p
            role="alert"
            className="mt-6 rounded-lg border border-border bg-muted px-4 py-3 text-base leading-6"
          >
            {authorized === false
              ? t("unavailableAuth")
              : !available
                ? t("unavailableConnection")
                : t("unavailableOutcome")}
          </p>
        ) : null}

        <section
          ref={ideaSection}
          tabIndex={-1}
          aria-label={t("steps.idea")}
          className={`${styles.decisions} ${styles.section}`}
        >
          {/* 決めた課題と問いは、開かなくても採用したアイデアの上に順に見せる。 */}
          {cards.length > 0 ? (
            <div className={styles.contextNotes}>
              {cards.map(({ label, key, color }) => (
                <StickyNote
                  key={key}
                  noteId={`outcome-${key}`}
                  color={color}
                  decisionPresentation="reference"
                  className={styles.contextNote}
                  style={{ width: "100%", height: "auto" }}
                >
                  <div className={styles.noteContent}>
                    <h2>{label}</h2>
                    <p>
                      {!available && (
                        <>
                          <span>{t("unconfirmed")}</span>
                          {"\n"}
                        </>
                      )}
                      {outcome?.[key] ?? t("unknown")}
                    </p>
                  </div>
                </StickyNote>
              ))}
            </div>
          ) : null}
          <StickyNote
            noteId="outcome-idea"
            color="yellow"
            decisionPresentation="reference"
            className={styles.adopted}
            style={{ width: "100%", height: "auto" }}
          >
            <div className={styles.noteContent}>
              <h2>{t("adoptedIdea")}</h2>
              <p>
                {!available && (
                  <>
                    <span>{t("unconfirmed")}</span>
                    {"\n"}
                  </>
                )}
                {outcome?.idea ?? t("unknown")}
              </p>
            </div>
          </StickyNote>
          {available && outcome ? (
            <OutcomeMap outcome={outcome} alternatives={mapAlternatives} />
          ) : null}
        </section>
        {mockup ? (
          <div ref={mockupSection} tabIndex={-1} className={styles.section}>
            {mockup}
          </div>
        ) : null}
        {canvas ? (
          <div ref={canvasSection} tabIndex={-1} className={styles.section}>
            {canvas}
          </div>
        ) : null}
        {prd ? (
          <div ref={prdSection} tabIndex={-1} className={styles.section}>
            {prd}
          </div>
        ) : null}
        {canExport ? (
          <section className={styles.export}>
            <h2 className="text-lg font-bold">{t("save")}</h2>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                ref={shareButtonRef}
                className="min-h-11"
                variant="outline"
                type="button"
                onClick={() => {
                  setShareSession((session) => session + 1);
                  setShareOpen(true);
                }}
              >
                <Share2 aria-hidden="true" />
                {t("share")}
              </Button>

              <Button
                className="min-h-11"
                variant="outline"
                type="button"
                onClick={() => void savePng()}
                disabled={copyPending || pngPending}
              >
                {pngPending
                  ? t("pngPending")
                  : pngSaved
                    ? t("saved")
                    : t("savePng")}
              </Button>

              <Button
                className="min-h-11"
                type="button"
                variant="outline"
                onClick={saveText}
                disabled={copyPending || pngPending}
              >
                {t("saveText")}
              </Button>

              <Button
                className="min-h-11"
                type="button"
                variant="outline"
                onClick={() => void copyText()}
                disabled={copyPending || pngPending}
              >
                {copyPending ? t("copyPending") : t("copy")}
              </Button>
            </div>
            {/* 閉じ終えるまで部品を外さず、閉じたらフォーカスを開いたボタンへ戻す。 */}
            <ShareCardDialog
              key={shareSession}
              outcome={outcome}
              open={shareOpen}
              onOpenChange={setShareOpen}
              onClosed={() => shareButtonRef.current?.focus()}
            />
          </section>
        ) : null}
        {downloadStarted && canExport ? (
          <p role="status" className="mt-3 text-base">
            {t("downloadStarted")}
          </p>
        ) : null}
        {copySucceeded && canExport ? (
          <p role="status" className="mt-3 text-base">
            {t("copied")}
          </p>
        ) : null}
        {saveFailed && canExport ? (
          <p role="alert" className="mt-3 text-base text-destructive">
            {t("saveFailed")}
          </p>
        ) : null}
        {copyFailed && canExport ? (
          <div className="mt-4 rounded-lg border border-destructive/40 bg-white p-4">
            <p role="alert" className="text-base">
              {t("copyFailed")}
            </p>
            <textarea
              readOnly
              aria-label={t("copyAll")}
              className="mt-3 h-56 w-full rounded-md border p-3 text-base"
              value={outputText}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        ) : null}
        {/* 次の一歩と AI の道具は消さず、文書の下に折りたたんで置く。 */}
        {followThrough || reflection ? (
          <details
            open={toolsOpen}
            onToggle={(event) => {
              const open = event.currentTarget.open;
              setToolsOpen(open);
              try {
                window.localStorage.setItem(TOOLS_OPEN_KEY, String(open));
              } catch {
                // 覚えておけなくても、開け閉めはできる。
              }
            }}
            className={styles.tools}
          >
            <summary>{t("tools")}</summary>
            {followThrough}
            {reflection}
          </details>
        ) : (
          /* 次の一歩の欄も AI の区画も無いときだけ、一般的な案内を出す。 */
          <section className="mt-8 rounded-lg border border-border bg-card p-4 sm:p-6">
            <h2 className="text-lg font-bold">{t("nextSteps")}</h2>
            <p className="mt-2 text-base leading-7">
              {t("nextStepsDescription")}
            </p>
          </section>
        )}
        {feedbackPrompt}
        {children}
        {recordInfo}

        <nav
          aria-label={t("pageNav")}
          className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 pb-8"
        >
          {onBackToBoard && (
            <Button type="button" variant="outline" onClick={onBackToBoard}>
              {t("backBoard")}
            </Button>
          )}

          <Link
            href="/home"
            className="inline-flex min-h-10 items-center rounded-lg px-2 text-base font-semibold text-primary underline underline-offset-4 hover:no-underline"
          >
            {t("backHome")}
          </Link>

          {additionalNavigation}
        </nav>

        {!authorized ? (
          <p className="text-xs leading-5 text-muted-foreground">
            {t("retention")}
          </p>
        ) : null}

        {footer || onOpenFeedback ? (
          <footer className="mt-6 border-t border-border pt-4 pb-8">
            {footer}

            {onOpenFeedback ? (
              <div className={footer ? "mt-3" : ""}>
                <Button
                  ref={feedbackButtonRef}
                  type="button"
                  variant="link"
                  className="h-auto px-0 text-sm text-muted-foreground"
                  onClick={onOpenFeedback}
                >
                  {t("feedback")}
                </Button>
              </div>
            ) : null}
          </footer>
        ) : null}
      </div>
    </main>
  );
}
