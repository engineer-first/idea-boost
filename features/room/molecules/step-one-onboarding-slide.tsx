"use client";

import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties, Ref, RefObject } from "react";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getStepGuideReferenceSlides,
  getStepGuideSlides,
  type StepGuideSlide,
  withCustomIdeaMapAxes,
  withoutDecidedQuestion,
  withoutVotesInDecision,
} from "../logic/step-guide-copy";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { useCustomIdeaMapAxes } from "./idea-map-settings-context";
import {
  isVotingSkippedInSteps,
  useBoardFlowSteps,
  useBoardStartPhase,
  useStepGuideAutoOpen,
} from "./skipped-steps-context";
import { StepGuideIllustration } from "./step-guide-illustration";
import styles from "./step-one-onboarding-slide.module.css";

export type StepGuideController = {
  open: (from?: HTMLElement | null) => void;
  /** このステップに開ける案内があるか（無ければ open しても何も出ない）。 */
  hasGuide: () => boolean;
};

export type StepOneOnboardingSlideProps = {
  phaseKey: string;
  userId: string;
  isReady: boolean;
  onReady?: () => void;
  // 「進め方」ボタンの外（中央のステップバー）から開くための操作。
  controllerRef?: Ref<StepGuideController>;
  // 「進め方」ボタンが画面に無いときに、閉じる動きの行き先とフォーカスの戻り先にする要素。
  alternateTriggerRef?: RefObject<HTMLElement | null>;
};

function isRendered(element: HTMLElement | null | undefined): boolean {
  return !!element && element.getClientRects().length > 0;
}

type GuideClosingStyle = CSSProperties & {
  "--guide-target-x": string;
  "--guide-target-y": string;
  "--guide-target-mid-x": string;
  "--guide-target-mid-y": string;
  "--guide-target-scale-x": string;
  "--guide-target-scale-y": string;
};

// スマホ縦ではスライドの中身が枠に収まらず縦にスクロールする。枠の中に押せる部品が無いので、
// スクロールする時だけ枠自体をキーボードで選べるようにし、見出しの後ろの図解まで送れるようにする。
function useScrollsVertically(element: HTMLElement | null) {
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    if (!element) {
      setScrolls(false);
      return;
    }
    // フォーカス中に幅が広がって収まっても行き先から外すと、フォーカスがダイアログの外へ落ちる。
    // 外すのはフォーカスが離れてからにする。
    const update = () =>
      setScrolls(
        element.scrollHeight > element.clientHeight ||
          element === element.ownerDocument.activeElement,
      );
    const updateAfterBlur = () =>
      setScrolls(element.scrollHeight > element.clientHeight);
    update();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    for (const child of Array.from(element.children)) observer?.observe(child);
    element.addEventListener("blur", updateAfterBlur);
    return () => {
      observer?.disconnect();
      element.removeEventListener("blur", updateAfterBlur);
    };
  });
  return scrolls;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function StepOneOnboardingIllustrationContent({
  kind,
  alt,
  votePhase,
}: {
  kind: StepGuideSlide["illustration"];
  alt: string;
  votePhase?: StepGuideSlide["votePhase"];
}) {
  const t = useTranslations("app.stepGuide");
  if (kind !== "many-notes" && kind !== "add-note") {
    return (
      <StepGuideIllustration kind={kind} alt={alt} votePhase={votePhase} />
    );
  }

  return (
    <svg
      aria-label={alt}
      className="h-full w-full"
      role="img"
      viewBox="0 0 640 270"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect fill="#f4f6f9" height="270" rx="24" width="640" />
      <circle cx="34" cy="36" fill="#e2e8f0" r="5" />
      <circle cx="52" cy="36" fill="#e2e8f0" r="5" />
      <circle cx="70" cy="36" fill="#e2e8f0" r="5" />
      <path d="M0 54h640" stroke="#e2e8f0" strokeWidth="2" />

      {kind === "many-notes" ? (
        <>
          <g transform="rotate(-5 165 158)">
            <rect
              fill="#f9e69b"
              height="142"
              rx="12"
              width="150"
              x="89"
              y="84"
            />
            <path
              d="M112 132h103M112 149h80"
              stroke="#c6a94f"
              strokeLinecap="round"
              strokeWidth="5"
            />
            <text
              fill="#514b38"
              fontSize="16"
              fontWeight="600"
              textAnchor="middle"
              x="164"
              y="185"
            >
              {t("diagrams.morning")}
            </text>
          </g>
          <g transform="rotate(4 321 158)">
            <rect
              fill="#d8eef8"
              height="142"
              rx="12"
              width="150"
              x="245"
              y="84"
            />
            <path
              d="M268 132h103M268 149h80"
              stroke="#8eb8ce"
              strokeLinecap="round"
              strokeWidth="5"
            />
            <text
              fill="#3b4f58"
              fontSize="16"
              fontWeight="600"
              textAnchor="middle"
              x="320"
              y="185"
            >
              {t("diagrams.forgotten")}
            </text>
          </g>
          <g transform="rotate(-3 477 158)">
            <rect
              fill="#dcebd8"
              height="142"
              rx="12"
              width="150"
              x="401"
              y="84"
            />
            <path
              d="M424 132h103M424 149h80"
              stroke="#91ae88"
              strokeLinecap="round"
              strokeWidth="5"
            />
            <text
              fill="#43533f"
              fontSize="16"
              fontWeight="600"
              textAnchor="middle"
              x="476"
              y="185"
            >
              {t("diagrams.tidying")}
            </text>
          </g>
        </>
      ) : null}

      {kind === "add-note" ? (
        <>
          <rect fill="#fff" height="186" rx="16" width="410" x="115" y="68" />
          <text fill="#526277" fontSize="14" fontWeight="600" x="143" y="99">
            {t("diagrams.onlyYou")}
          </text>
          <rect
            fill="#fff"
            height="38"
            rx="10"
            stroke="#b8c3d2"
            strokeWidth="2"
            width="354"
            x="143"
            y="110"
          />
          <text
            fill="#334155"
            fontSize="14"
            fontWeight="600"
            x="158"
            y="134"
            textAnchor="start"
          >
            {t("diagrams.writeNote")}
          </text>
          <path
            d="M225 154v16m-5-5 5 5 5-5"
            fill="none"
            stroke="#526277"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <rect fill="#f9e69b" height="58" rx="2" width="168" x="143" y="178" />
          <text fill="#514b38" fontSize="14" fontWeight="600" x="155" y="205">
            {t("diagrams.recentNoteExample")}
          </text>
        </>
      ) : null}
    </svg>
  );
}

function StepOneOnboardingIllustration(props: {
  kind: StepGuideSlide["illustration"];
  alt: string;
  votePhase?: StepGuideSlide["votePhase"];
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const updateScale = () => {
      if (canvas.offsetHeight === 0) return;
      setScale(Math.min(1, frame.clientHeight / canvas.offsetHeight));
    };
    updateScale();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(updateScale);
    observer?.observe(frame);
    observer?.observe(canvas);
    return () => observer?.disconnect();
  });
  const isMedia = ["many-notes", "add-note"].includes(props.kind);
  return (
    <div ref={frameRef} className={styles.illustrationFrame}>
      <div
        ref={canvasRef}
        className={`${styles.illustrationCanvas} ${isMedia ? styles.mediaIllustration : ""}`}
        style={{ "--illustration-scale": scale } as CSSProperties}
      >
        <StepOneOnboardingIllustrationContent {...props} />
      </div>
    </div>
  );
}

export function StepOneOnboardingSlide({
  phaseKey,
  userId,
  isReady,
  onReady,
  controllerRef,
  alternateTriggerRef,
}: StepOneOnboardingSlideProps) {
  const locale = useLocale();
  const t = useTranslations("app.stepGuide");
  const englishSlides = t.raw("slides") as Record<
    string,
    readonly StepGuideSlide[]
  >;
  const [open, setOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [slideTransition, setSlideTransition] = useState<"moving" | null>(null);
  const [slideDirection, setSlideDirection] = useState<"forward" | "backward">(
    "forward",
  );
  const [isClosingToGuide, setIsClosingToGuide] = useState(false);
  const [closingStyle, setClosingStyle] = useState<GuideClosingStyle | null>(
    null,
  );
  const autoOpen = useStepGuideAutoOpen();
  const dialogRef = useRef<HTMLDivElement>(null);
  const guideButtonRef = useRef<HTMLButtonElement>(null);
  const openedFromRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const pendingSlideIndexRef = useRef(0);
  const activeVisitRef = useRef<string | null>(null);
  const wasOpenRef = useRef(false);
  // 「進め方」から開ける案内。自動で開くかどうかは getStepGuideSlides で決める。
  const customIdeaMapAxes = useCustomIdeaMapAxes();
  const flowSteps = useBoardFlowSteps();
  const startPhase = useBoardStartPhase();
  const slides = withoutDecidedQuestion(
    withoutVotesInDecision(
      withCustomIdeaMapAxes(
        locale === "en"
          ? (englishSlides[phaseKey] ?? [])
          : getStepGuideReferenceSlides(phaseKey),
        phaseKey,
        customIdeaMapAxes,
        locale === "en" ? "en" : "ja",
      ),
      phaseKey,
      isVotingSkippedInSteps(flowSteps, Number(phaseKey.split("-")[0])),
      locale === "en" ? "en" : "ja",
    ),
    phaseKey,
    startPhase,
    locale === "en" ? "en" : "ja",
  );
  const slide = slides[slideIndex] ?? slides[0];
  const previewSlide = slideTransition
    ? slides[pendingSlideIndexRef.current]
    : undefined;
  const isLastSlide = slideIndex === slides.length - 1;
  const reduceMotion = useReducedMotion();
  // ダイアログの中身は親の再描画と別に差し込まれるので、要素が付いた時に測り直せるよう state で持つ。
  const [currentPage, setCurrentPage] = useState<HTMLDivElement | null>(null);
  const currentPageScrolls = useScrollsVertically(currentPage);
  // 表示中のスライドの枠は使い回すので、前のスライドで送った位置のまま次の見出しが上に隠れないよう先頭へ戻す。
  // biome-ignore lint/correctness/useExhaustiveDependencies: スライドが替わるたびに戻す
  useLayoutEffect(() => {
    if (currentPage) currentPage.scrollTop = 0;
  }, [currentPage, slideIndex]);

  const finishCloseToGuide = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(false);
  };

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setSlideTransition(null);
    setSlideIndex(0);
    pendingSlideIndexRef.current = 0;
    setIsClosingToGuide(false);
    setClosingStyle(null);
    if (
      !isReady ||
      autoOpen === "wait" ||
      getStepGuideSlides(phaseKey).length === 0
    ) {
      activeVisitRef.current = null;
      setOpen(false);
      return;
    }

    if (autoOpen === "skip") {
      activeVisitRef.current = null;
      setOpen(false);
      onReady?.();
      return;
    }

    const storageKey = stepGuideSeenStorageKey(userId, phaseKey);
    // StrictModeのEffect再実行では、この訪問で開いた案内を閉じない。
    if (activeVisitRef.current === storageKey) return;
    activeVisitRef.current = storageKey;
    try {
      if (localStorage.getItem(storageKey) === "seen") {
        setOpen(false);
        onReady?.();
        return;
      }
      localStorage.setItem(storageKey, "seen");
    } catch {
      // ストレージを使えない環境では、この表示中だけ一度表示する。
    }
    setOpen(true);
  }, [isReady, autoOpen, phaseKey, userId, onReady]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      return;
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      onReady?.();
    }
  }, [open, onReady]);

  useEffect(() => {
    if (slideTransition === null) return;

    const timeoutId = window.setTimeout(() => {
      setSlideIndex(pendingSlideIndexRef.current);
      setSlideTransition(null);
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [slideTransition]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  const openGuide = (from: HTMLElement | null = guideButtonRef.current) => {
    openedFromRef.current = from;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsClosingToGuide(false);
    setClosingStyle(null);
    setSlideTransition(null);
    pendingSlideIndexRef.current = 0;
    setSlideIndex(0);
    setOpen(true);
  };

  useImperativeHandle(controllerRef, () => ({
    open: (from) => openGuide(from ?? alternateTriggerRef?.current ?? null),
    hasGuide: () => isReady && slides.length > 0,
  }));

  // 開いた部品へ戻す。開いている間に画面幅が変わってその部品が隠れたときや、
  // 自動で開いたときは、画面に出ている方の入口へ戻す。
  const returnTarget = (): HTMLElement | null => {
    const openedFrom = openedFromRef.current?.isConnected
      ? openedFromRef.current
      : null;
    const candidates = [
      openedFrom,
      guideButtonRef.current,
      alternateTriggerRef?.current ?? null,
    ];
    return (
      candidates.find((element) => isRendered(element)) ??
      openedFrom ??
      guideButtonRef.current
    );
  };

  const transitionToSlide = (
    targetIndex: number,
    direction: "forward" | "backward",
  ) => {
    if (
      slideTransition !== null ||
      targetIndex < 0 ||
      targetIndex >= slides.length ||
      targetIndex === slideIndex
    ) {
      return;
    }
    pendingSlideIndexRef.current = targetIndex;
    setSlideDirection(direction);
    setSlideTransition("moving");
  };

  const advanceSlide = () => {
    if (isLastSlide) return;
    transitionToSlide(slideIndex + 1, "forward");
  };

  const renderPage = (item: StepGuideSlide, preview: boolean) => (
    <div
      ref={preview ? undefined : setCurrentPage}
      aria-hidden={preview || undefined}
      {...(!preview && currentPageScrolls
        ? { role: "group", "aria-label": item.title, tabIndex: 0 }
        : {})}
      className={`${styles.slidePage} ${preview ? styles.previewPage : styles.currentPage}`}
      onAnimationEnd={
        preview
          ? undefined
          : (event) => {
              if (
                event.target !== event.currentTarget ||
                slideTransition === null
              )
                return;
              setSlideIndex(pendingSlideIndexRef.current);
              setSlideTransition(null);
            }
      }
    >
      {/* 読み上げとキーボードは見出し・説明を先にたどる。PC は CSS の order で図解を上に置く。 */}
      <DialogHeader className={styles.slideText}>
        {preview ? (
          <>
            <h2 className="text-xl font-semibold leading-snug">{item.title}</h2>
            <p className="max-w-2xl text-balance text-base leading-6 text-muted-foreground">
              {item.description}
            </p>
          </>
        ) : (
          <>
            <DialogTitle className="text-xl leading-snug">
              {item.title}
            </DialogTitle>
            <DialogDescription className="max-w-2xl text-balance text-base leading-6">
              {item.description}
            </DialogDescription>
          </>
        )}
      </DialogHeader>
      <figure className={styles.illustration}>
        {item.videoSrc ? (
          <video
            aria-label={item.illustrationAlt}
            autoPlay={!reduceMotion}
            controls={reduceMotion}
            loop={!reduceMotion}
            muted
            playsInline
            preload="auto"
            className="h-full w-full object-contain"
            src={item.videoSrc}
          />
        ) : (
          <StepOneOnboardingIllustration
            kind={item.illustration}
            alt={item.illustrationAlt}
            votePhase={item.votePhase}
          />
        )}
      </figure>
    </div>
  );

  const start = () => {
    const dialogElement = dialogRef.current;
    const guideButton = returnTarget();
    if (!dialogElement || !guideButton) {
      setOpen(false);
      return;
    }

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setOpen(false);
      return;
    }

    const dialogBounds = dialogElement.getBoundingClientRect();
    const buttonBounds = guideButton.getBoundingClientRect();
    const targetX =
      buttonBounds.left +
      buttonBounds.width / 2 -
      (dialogBounds.left + dialogBounds.width / 2);
    const targetY =
      buttonBounds.top +
      buttonBounds.height / 2 -
      (dialogBounds.top + dialogBounds.height / 2);
    const scaleX =
      dialogBounds.width > 0
        ? Math.max(buttonBounds.width / dialogBounds.width, 0.01)
        : 0.08;
    const scaleY =
      dialogBounds.height > 0
        ? Math.max(buttonBounds.height / dialogBounds.height, 0.01)
        : 0.08;

    setClosingStyle({
      "--guide-target-x": `${targetX}px`,
      "--guide-target-y": `${targetY}px`,
      "--guide-target-mid-x": `${targetX * 0.76}px`,
      "--guide-target-mid-y": `${targetY * 0.76}px`,
      "--guide-target-scale-x": `${scaleX}`,
      "--guide-target-scale-y": `${scaleY}`,
    });
    setIsClosingToGuide(true);
    closeTimerRef.current = window.setTimeout(finishCloseToGuide, 380);
  };

  return (
    <>
      {isReady && slides.length > 0 ? (
        <Button
          ref={guideButtonRef}
          data-testid="step-one-onboarding-trigger"
          type="button"
          variant="outline"
          className="pointer-events-auto h-auto shrink-0 rounded-none rounded-r-xl border-0 border-l border-border bg-transparent px-3 text-sm shadow-none transition hover:bg-muted"
          onClick={() => openGuide()}
        >
          {t("ui.openGuide")}
        </Button>
      ) : null}
      <Dialog
        open={open && isReady && slide !== undefined}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
            setIsClosingToGuide(false);
            setClosingStyle(null);
          }
          if (!nextOpen) setSlideTransition(null);
          setOpen(nextOpen);
        }}
      >
        {slide ? (
          <DialogContent
            ref={dialogRef}
            onCloseAutoFocus={(event) => {
              const target = returnTarget();
              openedFromRef.current = null;
              if (!target) return;
              event.preventDefault();
              target.focus();
            }}
            data-closing-to-guide={isClosingToGuide ? "true" : undefined}
            className={`${styles.dialog} gap-0 rounded-xl border-border bg-background text-foreground shadow-tool data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 ${isClosingToGuide ? styles.flyToGuide : ""}`}
            style={{
              top: "50%",
              translate: "-50% -50%",
              ...closingStyle,
              ...(isClosingToGuide && !open
                ? { animation: "none", opacity: 0, pointerEvents: "none" }
                : {}),
            }}
          >
            <div
              data-testid="step-one-onboarding-slide-content"
              data-slide-transition={slideTransition ?? "idle"}
              data-slide-direction={slideDirection}
              className={styles.slideContent}
            >
              <div className="flex justify-center">
                <ol
                  aria-label={t("ui.progress")}
                  className="m-0 flex list-none items-center gap-1.5 p-0"
                >
                  {slides.map((item, index) => (
                    <li
                      key={item.title}
                      aria-current={index === slideIndex ? "step" : undefined}
                      aria-label={t("ui.slideNumber", {
                        current: index + 1,
                        total: slides.length,
                      })}
                    >
                      <button
                        aria-label={t("ui.goToSlide", { number: index + 1 })}
                        className="flex h-8 w-fit items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        disabled={
                          slideTransition !== null || index >= slideIndex
                        }
                        onClick={() => transitionToSlide(index, "backward")}
                        type="button"
                      >
                        <span
                          aria-hidden="true"
                          className={`block h-1.5 rounded-full ${
                            index === slideIndex
                              ? "w-6 bg-primary"
                              : "w-3 bg-muted-foreground/25"
                          }`}
                        />
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
              <div
                className={`${styles.slideViewport} ${slideTransition ? (slideDirection === "forward" ? styles.movingForward : styles.movingBackward) : ""}`}
              >
                {renderPage(slide, false)}
                {previewSlide ? renderPage(previewSlide, true) : null}
              </div>
              <DialogFooter className="mt-4 shrink-0 justify-center sm:justify-center">
                {isLastSlide ? (
                  <Button
                    className="h-12 min-w-52 rounded-lg px-8 text-base"
                    disabled={isClosingToGuide}
                    onClick={start}
                  >
                    {t("ui.start")}
                  </Button>
                ) : (
                  <Button
                    className="h-12 min-w-52 rounded-lg px-8 text-base"
                    onClick={advanceSlide}
                  >
                    {t("ui.next")}
                  </Button>
                )}
              </DialogFooter>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
