import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import type { NoteColor } from "@/contracts/room-protocol";
import { getLandingEntry } from "@/features/landing/logic/landing-entry";
import {
  landingCtaClass,
  landingHeaderCtaClass,
  landingLinkClass,
} from "@/features/landing/logic/landing-styles";
import lp from "@/features/landing/molecules/landing.module.css";
import { LandingBackgroundSection } from "@/features/landing/molecules/landing-background-section";
import { LandingFaqSection } from "@/features/landing/molecules/landing-faq-section";
import { LandingFlowDetails } from "@/features/landing/molecules/landing-flow-details";
import { LandingGroupingSection } from "@/features/landing/molecules/landing-grouping-section";
import { LandingHeaderCodeEntry } from "@/features/landing/molecules/landing-header-code-entry";
import { LandingMottoSection } from "@/features/landing/molecules/landing-motto-section";
import { LandingOutcomesSection } from "@/features/landing/molecules/landing-outcomes-section";
import { LandingPopularGuides } from "@/features/landing/molecules/landing-popular-guides";
import { LandingSiteNav } from "@/features/landing/molecules/landing-site-nav";
import { LandingWhySection } from "@/features/landing/molecules/landing-why-section";
import { StickyNote } from "@/features/notes";
import landing from "@/messages/ja/landing.json";
import s from "./shared.module.css";
import Image from "./stubs/image";

export const copy = landing.landingCopy;
export const entry = getLandingEntry(false);
export const prompt = landing.landingMoodPrompt;
export const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 今の LP に無い文言。印は画面の下の切り替えで消せる。 */
export function New({ children }: { children: ReactNode }) {
  return <span data-new="">{children}</span>;
}

export function Cta({
  className = "",
  children = entry.label,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <a href={entry.href} className={`${landingCtaClass} ${s.cta} ${className}`}>
      {children}
    </a>
  );
}

/** 今の LP と同じ中身のヘッダー。 */
export function Header({ tone = "ink" }: { tone?: "ink" | "paper" }) {
  return (
    <header className={s.header} data-tone={tone}>
      <p className={s.brand}>
        <Image src="/brand/ideaboost-icon-96.png" width={32} height={32} />
        {copy.brand}
      </p>
      <div className={s.headerLinks}>
        <LandingHeaderCodeEntry locale="ja" />
        <a href={entry.loginHref} className={landingLinkClass}>
          {copy.login}
        </a>
        <a href={entry.href} className={landingHeaderCtaClass}>
          {entry.label}
        </a>
      </div>
    </header>
  );
}

export function Page({
  children,
  pageRef,
  className = "",
}: {
  children: ReactNode;
  pageRef?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  return (
    <main
      ref={pageRef}
      data-testid="landing-scroll"
      className={`${lp.theme} ${s.page} ${className}`}
    >
      {children}
    </main>
  );
}

/** 付箋（本物の StickyNote）を、大きさと字の大きさだけ決めて置く。 */
export function Note({
  id,
  text,
  color,
  width = 240,
  height = 160,
  size = 26,
  className = "",
  ...props
}: Omit<ComponentProps<typeof StickyNote>, "noteId" | "children"> & {
  id: string;
  text: ReactNode;
  size?: number;
  color?: NoteColor;
}) {
  return (
    <StickyNote
      noteId={id}
      color={color}
      width={width}
      height={height}
      className={`${s.note} ${className}`}
      style={{ fontSize: size, padding: size * 0.7 }}
      {...props}
    >
      <span>{text}</span>
    </StickyNote>
  );
}

/** 語の切れ目でだけ折り返す。 */
export function Phrases({ of }: { of: readonly string[] }) {
  return of.map((phrase) => (
    <span key={phrase} className="inline-block">
      {phrase}
    </span>
  ));
}

const FOLDS = {
  motto: {
    title: copy.motto.theme,
    body: <LandingMottoSection locale="ja" />,
  },
  grouping: {
    title: copy.grouping.heading.join(""),
    body: <LandingGroupingSection locale="ja" />,
  },
  why: {
    title: copy.why.heading.join(""),
    body: <LandingWhySection locale="ja" />,
  },
  outcomes: {
    title: copy.examples.heading,
    body: <LandingOutcomesSection locale="ja" />,
  },
  background: {
    title: copy.background.heading,
    body: <LandingBackgroundSection locale="ja" />,
  },
} as const;
export type FoldKey = keyof typeof FOLDS;

/** 読み物は 1 か所に畳む。中身は今の LP の節をそのまま使う（HTML には最初から入っている）。 */
export function Tail({
  folds,
  tone = "canvas",
}: {
  folds: readonly FoldKey[];
  tone?: "canvas" | "board";
}) {
  return (
    <div className={s.tail} data-tone={tone}>
      <div className={s.tailInner}>
        <LandingFaqSection locale="ja" />
      </div>
      <div className={s.folds}>
        {folds.map((key) => (
          <details key={key} className={s.fold}>
            <summary>{FOLDS[key].title}</summary>
            {FOLDS[key].body}
          </details>
        ))}
      </div>
      <div className={s.tailInner}>
        <LandingFlowDetails locale="ja" entry={entry} />
      </div>
      <footer className={s.foot}>
        <LandingSiteNav locale="ja" />
        <LandingPopularGuides locale="ja" />
        <p>{copy.disclaimer}</p>
      </footer>
    </div>
  );
}

/** 要素の大きさ（px）。 */
export function useSize<T extends HTMLElement>(
  ref: RefObject<T | null>,
  mounted = true,
) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!mounted || !element) return;
    const read = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, mounted]);
  return size;
}

/** スクロールのたびに 1 フレーム 1 回だけ呼ぶ。 */
export function useOnScroll(
  ref: RefObject<HTMLElement | null>,
  read: (scroller: HTMLElement) => void,
) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    let frame = 0;
    const run = () => {
      frame = 0;
      latest.current(scroller);
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };
    run();
    scroller.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
    };
  }, [ref]);
}
