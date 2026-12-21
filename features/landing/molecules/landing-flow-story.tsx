"use client";

// LP の本体。ボードを画面に留め、スクロールに合わせて 5 場面で進む（2026-12-10 の刷新、B）。
// スクロールで起きることは 1 つだけ：ばらばらの困りごとが、問い・案・票を経て 1 つの決定になる。
//
// - 最初の描画（と JavaScript が動かない環境）では 5 場面を縦に並べ、文と絵を全部見せる。
// - 広い画面で動きを減らす設定がないと分かってから、留まるボードに切り替える。
// - 場面は離れた値（0〜4）で、変わったときだけ描き直す。毎フレームの値は持たない。
// - 場面の切り替えは CSS の transition で、文を先に消し、絵が落ち着いてから文を出す。
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "../logic/landing-content";
import { landingHeadingClass } from "../logic/landing-styles";
import styles from "./landing.module.css";
import { LandingFlowArt } from "./landing-flow-art";

/** 留まるボードにしてよい画面。狭い画面・低い画面・動きを減らす設定では縦に並べたまま。 */
const STAGE_QUERY =
  "(min-width: 1024px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)";

const SCENE_COUNT = 5;

/**
 * 場面ごとの色。アプリの流れの絵のステップの種類（個人で書く・共有・整理・投票・決定）に合わせ、新しい色は作らない。
 * 場面が変わると、ボードの地と目次の印がいっせいにこの色へ変わる。
 */
const sceneColors = [
  "var(--ib-color-step-write)",
  "var(--ib-color-step-share)",
  "var(--ib-color-step-organize)",
  "var(--ib-color-step-vote)",
  "var(--ib-color-state-decided)",
] as const;

function sceneColorStyle(index: number): CSSProperties {
  return { "--flow-step": sceneColors[index] } as CSSProperties;
}

/** 留まる区間の中のどこまで読み進めたか（0〜1）から、今の場面を決める。 */
export function sceneAt(progress: number): number {
  if (!(progress > 0)) return 0;
  return Math.min(SCENE_COUNT - 1, Math.floor(progress * SCENE_COUNT));
}

function scrollParentOf(element: HTMLElement): HTMLElement | null {
  return element.closest<HTMLElement>("[data-testid='landing-scroll']");
}

export function LandingFlowStory({
  locale = "ja",
  after,
}: {
  locale?: AppLocale;
  /** 場面の後に続ける物（始めるボタン・くわしい説明）。 */
  after?: ReactNode;
}) {
  const copy = getLandingContent(locale).landingCopy;
  const story = copy.flowStory;
  const trackRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(false);
  const [scene, setScene] = useState(0);

  useEffect(() => {
    // 画面の条件を調べられない環境では、縦に並べたまま全部見せる。
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(STAGE_QUERY);
    const update = () => setStage(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!stage || !track) return;
    const scroller = scrollParentOf(track);
    const target: HTMLElement | Window = scroller ?? window;
    let frame = 0;
    const read = () => {
      frame = 0;
      const rect = track.getBoundingClientRect();
      const top = scroller ? scroller.getBoundingClientRect().top : 0;
      const stick = track.firstElementChild?.getBoundingClientRect().height;
      const distance = rect.height - (stick ?? 0);
      setScene(sceneAt(distance > 0 ? (top - rect.top) / distance : 0));
      // ボードが画面の上の方に来るまでは、盤面の中の物を出す動きを止めておく（付箋は、見ている前で書かれる）。
      // 毎フレームの値は React の state を通さず、属性を直に切り替える。
      const height = scroller ? scroller.clientHeight : window.innerHeight;
      track.toggleAttribute("data-ahead", rect.top - top > height * 0.3);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    target.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      target.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [stage]);

  /** 目次で押した場面の、留まる区間の中ほどへ進める。 */
  function goTo(index: number): void {
    const track = trackRef.current;
    if (!track) return;
    const scroller = scrollParentOf(track);
    const rect = track.getBoundingClientRect();
    const stick = track.firstElementChild?.getBoundingClientRect().height ?? 0;
    const distance = rect.height - stick;
    const top = scroller ? scroller.getBoundingClientRect().top : 0;
    const offset = rect.top - top + ((index + 0.5) / SCENE_COUNT) * distance;
    (scroller ?? window).scrollBy({ top: offset, behavior: "smooth" });
  }

  return (
    <section
      className={`${styles.theme} ${styles.flowStory}`}
      aria-labelledby="landing-steps"
      data-analytics-section="flow"
      data-stage={stage ? "on" : "off"}
      data-scene={scene}
      style={{ "--flow-current": sceneColors[scene] } as CSSProperties}
    >
      {/* 変わらない節の見出しは、場面が始まる前に 1 回だけ見せて退かせる。場面の中でいちばん大きいのは、場面の名前と番号。 */}
      <h2
        id="landing-steps"
        className={`${landingHeadingClass} ${styles.flowHeading}`}
      >
        {copy.stepsHeading.map((phrase, index) => (
          <span key={phrase} className="inline-block">
            {locale === "en" && index > 0 ? " " : null}
            {phrase}
          </span>
        ))}
      </h2>
      <div ref={trackRef} className={styles.flowTrack}>
        <div className={styles.flowStage} data-flow-stage="">
          {/* 目次は 5 本の帯。済んだ場面と今の場面を、その場面の色で塗って進み具合を見せる。 */}
          <ol className={styles.flowToc}>
            {story.scenes.map((item, index) => (
              <li key={item.title} style={sceneColorStyle(index)}>
                <a
                  className={styles.flowTocLink}
                  href={`#landing-scene-${index + 1}`}
                  aria-current={stage && index === scene ? "step" : undefined}
                  data-state={
                    index < scene
                      ? "done"
                      : index === scene
                        ? "current"
                        : "next"
                  }
                  onClick={(event) => {
                    if (!stage) return;
                    event.preventDefault();
                    goTo(index);
                  }}
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ol>
          <ol className={styles.flowScenes}>
            {story.scenes.map((item, index) => (
              <li
                key={item.title}
                id={`landing-scene-${index + 1}`}
                className={styles.flowScene}
                style={sceneColorStyle(index)}
                data-active={!stage || index === scene ? "true" : "false"}
                data-place={
                  index < scene
                    ? "before"
                    : index === scene
                      ? "current"
                      : "after"
                }
              >
                <div className={styles.flowSceneText}>
                  <h3>
                    <span className={styles.flowSceneNumber}>
                      {index + 1}
                      <span
                        aria-hidden="true"
                        className={styles.flowSceneTotal}
                      >
                        /{SCENE_COUNT}
                      </span>
                    </span>{" "}
                    <span className={styles.flowSceneTitle}>{item.title}</span>
                  </h3>
                  <p>{item.line}</p>
                </div>
                <div className={styles.flowSceneArt}>
                  <LandingFlowArt scene={index} locale={locale} />
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {after}
    </section>
  );
}
