"use client";

// LP の始まり。大きな 1 枚の盤面の上を、スクロールでカメラが動く（2027-01-01、オーナーが見比べの案 2 を採用）。
// 困りごと → 問い → 案 → 票 → 決定までを通して見せ、最後に引いて全体を見せる。くわしい理由は下の節が受け持つ。
//
// - 最初の描画（と JavaScript が動かない環境・低い画面・動きを減らす設定）では、1 画面目の下に 5 場面を縦に並べる。
// - 1 画面目は画面の大きさに合わせて CSS で組み、旅する形に切り替わっても動かさない（読み込みの途中でずれない）。
// - 毎フレームのカメラは React の state を通さず transform を直に書く。state は止まり場所が変わったときだけ変える。
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import type { RoomStepPhase } from "@/contracts/phase";
import type { AppLocale } from "@/lib/i18n/locale";
import {
  heroCamera,
  JOURNEY_LAYOUTS,
  JOURNEY_PACE,
  JOURNEY_STAGE_QUERY,
  JOURNEY_STOPS,
  JOURNEY_TALL_QUERY,
  type JourneyStop,
  journeyCamera,
  LAST_STOP,
} from "../logic/journey-board";
import { getLandingContent } from "../logic/landing-content";
import type { LandingEntry } from "../logic/landing-entry";
import { landingLinkPrefetch } from "../logic/landing-link-prefetch";
import { landingCtaClass } from "../logic/landing-styles";
import type { JourneyParts } from "./landing-demos";
import styles from "./landing-journey.module.css";
import {
  JourneyIdeaArt,
  JourneyIssueArt,
  JourneyQuestionArt,
} from "./landing-journey-art";
import { JourneyPartsContext } from "./landing-journey-note";
import { LandingPhrases } from "./landing-phrases";

function stepPhase(phase: 1 | 2 | 3, step: number): RoomStepPhase {
  return { kind: "step", phase, step };
}
const FIRST_STEP = stepPhase(1, 1);
/** 止まり場所ごとの、アプリのステップ。上の帯と目次の点の色に使う。 */
const PHASES: Record<JourneyStop, RoomStepPhase | null> = {
  hero: null,
  issue: FIRST_STEP,
  group: stepPhase(1, 3),
  question: stepPhase(2, 4),
  idea: stepPhase(3, 1),
  vote: stepPhase(3, 4),
  decide: stepPhase(3, 5),
  all: null,
};
/** 5 場面（flowStory.scenes）の区画と、その題を見せている止まり場所。 */
const SCENES = [
  { area: "issue", stops: ["issue", "group"] },
  { area: "question", stops: ["question"] },
  { area: "idea", stops: ["idea"] },
  { area: "idea", stops: ["vote"] },
  { area: "idea", stops: ["decide", "all"] },
] as const satisfies readonly {
  area: "issue" | "question" | "idea";
  stops: readonly JourneyStop[];
}[];
/** アイデアの区画は 3 場面で 1 つ。着くまでは最初の題を見せておく。 */
const IDEA_SCENE = 2;

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/**
 * 読み始めた合図。どれかが来たら、ルームの部品を読む。最初の表示と通信を取り合わないようにするためで、
 * それまでと届くまでの間は、同じ見た目の紙の付箋を見せる。
 */
const READING_EVENTS = [
  "scroll",
  "pointermove",
  "pointerdown",
  "keydown",
] as const;

// dynamic で読むと、部品の JS も CSS も最初の表示に含まれない。
const JourneyPartsLoader = dynamic(
  () => import("./landing-demos").then((module) => module.JourneyPartsLoader),
  { ssr: false },
);

/** 読み始めたか。 */
function useReading(): boolean {
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const start = () => {
      controller.abort();
      setReading(true);
    };
    // LP は画面全体ではなく中の枠でスクロールするので、capture で受ける。
    for (const type of READING_EVENTS)
      window.addEventListener(type, start, {
        capture: true,
        passive: true,
        signal: controller.signal,
      });
    return () => controller.abort();
  }, []);
  return reading;
}

export type LandingJourneyProps = {
  locale?: AppLocale;
  entry: LandingEntry;
  /** 1 画面目（見出し・始める付箋・問いと決定の付箋）。 */
  hero: ReactNode;
  /** A/B テストの変種の見出し。目次の最初の点の名前に使う。無ければ今の文言。 */
  heading?: readonly string[];
};

export function LandingJourney({
  locale = "ja",
  entry,
  hero,
  heading,
}: LandingJourneyProps) {
  const copy = getLandingContent(locale).landingCopy;
  const { scenes } = copy.flowStory;
  const trackRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [stopIndex, setStopIndex] = useState(0);
  const stage = useMediaQuery(JOURNEY_STAGE_QUERY);
  const form = useMediaQuery(JOURNEY_TALL_QUERY) ? "tall" : "wide";
  const reading = useReading();
  const [parts, setParts] = useState<JourneyParts | null>(null);
  const stop = JOURNEY_STOPS[stopIndex];
  const reached = (name: JourneyStop) =>
    !stage || stopIndex >= JOURNEY_STOPS.indexOf(name);

  useEffect(() => {
    const track = trackRef.current;
    const view = viewRef.current;
    const heroLayer = heroRef.current;
    const world = worldRef.current;
    if (!stage || !track || !view || !heroLayer || !world) return;
    const scroller = track.closest<HTMLElement>(
      "[data-testid='landing-scroll']",
    );
    const target = scroller ?? window;
    let frame = 0;
    const read = () => {
      frame = 0;
      const size = { width: view.clientWidth, height: view.clientHeight };
      const top = scroller?.getBoundingClientRect().top ?? 0;
      const progress =
        (top - track.getBoundingClientRect().top) /
        (size.height * JOURNEY_PACE);
      const { zoom, x, y } = journeyCamera(form, size, progress);
      const first = heroCamera(form, size);
      world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
      // 1 画面目は、始まりのカメラで画面にぴったり合う 1 枚として、盤面と一緒に動かす。
      const ratio = zoom / first.zoom;
      heroLayer.style.transform =
        ratio === 1 && x === first.x && y === first.y
          ? ""
          : `translate(${x - first.x * ratio}px, ${y - first.y * ratio}px) scale(${ratio})`;
      // 点の地も盤面と一緒に動かす。引いたときは間を広げ、点が詰まって見えないようにする。
      const cell = 24 * ratio * (ratio < 0.6 ? 2 : 1);
      view.style.backgroundSize = `${cell}px ${cell}px`;
      view.style.backgroundPosition = `${x}px ${y}px`;
      setStopIndex(Math.min(LAST_STOP, Math.max(0, Math.round(progress || 0))));
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    // 先へ進んだ後に Tab で 1 画面目の付箋へ戻ってきたら、1 画面目を見せる。
    const showHero = () => {
      const top = scroller?.getBoundingClientRect().top ?? 0;
      const passed = track.getBoundingClientRect().top - top;
      if (passed < -view.clientHeight * JOURNEY_PACE * 0.5)
        target.scrollBy({ top: passed, behavior: "instant" });
    };
    read();
    heroLayer.addEventListener("focusin", showHero);
    target.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      cancelAnimationFrame(frame);
      heroLayer.removeEventListener("focusin", showHero);
      target.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      for (const element of [world, heroLayer]) element.style.transform = "";
      view.style.backgroundSize = "";
      view.style.backgroundPosition = "";
    };
  }, [stage, form]);

  function goTo(index: number, behavior: ScrollBehavior = "smooth"): void {
    const track = trackRef.current;
    const view = viewRef.current;
    if (!stage || !track || !view) return;
    const scroller = track.closest<HTMLElement>(
      "[data-testid='landing-scroll']",
    );
    const top = scroller?.getBoundingClientRect().top ?? 0;
    (scroller ?? window).scrollBy({
      top:
        track.getBoundingClientRect().top -
        top +
        index * view.clientHeight * JOURNEY_PACE,
      behavior,
    });
  }

  const stopNames = [
    (heading ?? copy.heading).join(locale === "en" ? " " : ""),
    scenes[0].title,
    copy.grouping.heading.join(locale === "en" ? " " : ""),
    scenes[1].title,
    scenes[2].title,
    scenes[3].title,
    scenes[4].title,
    copy.closing.join(locale === "en" ? " " : ""),
  ];
  const phase = PHASES[stop];
  const art = [
    <JourneyIssueArt
      key="issue"
      locale={locale}
      shown={reached("issue")}
      grouped={reached("group")}
    />,
    <JourneyQuestionArt
      key="question"
      locale={locale}
      shown={reached("question")}
    />,
    <JourneyIdeaArt
      key="idea"
      locale={locale}
      shown={reached("idea")}
      voted={stage && reached("vote")}
      decided={stage && reached("decide")}
    />,
    // 旅する形では、アイデアの区画の 1 枚の絵が投票と決定まで進む。
    stage ? null : (
      <JourneyIdeaArt key="vote" locale={locale} voted decided={false} />
    ),
    stage ? null : (
      <JourneyIdeaArt key="decide" locale={locale} voted decided />
    ),
  ];

  return (
    <JourneyPartsContext.Provider value={parts}>
      {reading ? <JourneyPartsLoader onLoad={setParts} /> : null}
      <div
        ref={trackRef}
        className={styles.track}
        data-stage={stage ? "on" : "off"}
        style={
          {
            "--journey-length": LAST_STOP * JOURNEY_PACE + 1,
          } as CSSProperties
        }
      >
        <div ref={viewRef} className={styles.view} data-stop={stop}>
          <div ref={heroRef} className={styles.heroLayer}>
            {hero}
          </div>
          {/* 目次。区画の色の点で、今いる所と残りを見せる。 */}
          <nav
            className={styles.dots}
            aria-label={copy.stepsHeading.join(locale === "en" ? " " : "")}
          >
            {JOURNEY_STOPS.map((name, index) => (
              <button
                key={name}
                type="button"
                aria-label={stopNames[index]}
                aria-current={name === stop ? "step" : undefined}
                data-phase={PHASES[name]?.phase}
                onClick={() => goTo(index)}
              />
            ))}
          </nav>
          <div
            // 形が替わるときは作り直す。同じ要素のまま動かすと、読み込みの途中のずれ（CLS）に数えられる。
            key={stage ? "stage" : "stack"}
            ref={worldRef}
            className={styles.world}
            style={stage ? JOURNEY_LAYOUTS[form].world : undefined}
          >
            <svg
              aria-hidden="true"
              className={`${styles.lines} ${styles.onlyWide}`}
              viewBox="0 0 2920 2130"
            >
              <path d="M 1400 560 C 1460 560 1450 400 1506 400" />
              <path d="M 2620 794 V 1336" />
              <path d="M 1506 1740 H 1414" />
            </svg>
            <svg
              aria-hidden="true"
              className={`${styles.lines} ${styles.onlyTall}`}
              viewBox="0 0 770 1930"
            >
              <path d="M 590 704 V 1356" />
              <path d="M 398 1650 H 368" />
            </svg>
            <section className={styles.flow} aria-labelledby="landing-steps">
              <h2 id="landing-steps" className={styles.flowHeading}>
                <LandingPhrases phrases={copy.stepsHeading} locale={locale} />
              </h2>
              <ol className={styles.scenes}>
                {SCENES.map(({ area, stops }, index) => {
                  const { title, line } = scenes[index];
                  const current =
                    !stage ||
                    area !== "idea" ||
                    (stops as readonly JourneyStop[]).includes(stop) ||
                    (index === IDEA_SCENE && !reached("idea"));
                  return (
                    <li key={title} className={styles.area} data-area={area}>
                      {/* 見えていない題と文も、読み上げには残す。 */}
                      <div
                        className={styles.words}
                        data-in={current || undefined}
                      >
                        <h3 className={styles.title}>{title}</h3>
                        <p className={styles.line}>{line}</p>
                      </div>
                      {art[index]}
                    </li>
                  );
                })}
              </ol>
            </section>
            <div
              className={styles.closing}
              data-in={!stage || stop === "all" || undefined}
            >
              <p className={styles.closingText}>
                <LandingPhrases phrases={copy.closing} locale={locale} />
              </p>
              <Link
                href={entry.href}
                prefetch={landingLinkPrefetch(entry.href)}
                className={`${landingCtaClass} ${styles.closingCta}`}
                data-analytics-cta="start"
                onFocus={() => {
                  if (stop !== "all") goTo(LAST_STOP, "instant");
                }}
              >
                {entry.label}
              </Link>
            </div>
          </div>
          {stage && parts ? (
            <div
              aria-hidden="true"
              className={styles.trail}
              data-in={phase !== null || undefined}
            >
              <parts.BoardPictureTrail phase={phase ?? FIRST_STEP} />
            </div>
          ) : null}
        </div>
        {/* 使い方の場面まで見たかを数える印（lib/analytics/landing-sections.ts）。区画はカメラで動くので、進みの位置に置く。 */}
        <i
          aria-hidden="true"
          className={styles.flowMark}
          data-analytics-section="flow"
        />
      </div>
    </JourneyPartsContext.Provider>
  );
}
