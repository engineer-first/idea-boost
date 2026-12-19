"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import styles from "./landing-motto.module.css";
import type { MottoDemoKind, MottoDemoStatus } from "./landing-motto-demos";

// ルームの本物の部品は重いので、最初の表示には含めず、場面が近づいてから読み込む。
const LandingMottoDemo = dynamic(
  () =>
    import("./landing-motto-demos").then((module) => module.LandingMottoDemo),
  { ssr: false },
);

/** 文言（motto.items）と同じ順番。 */
const KINDS: readonly MottoDemoKind[] = [
  "write",
  "react",
  "vote",
  "deadline",
  "question",
  "decide",
];
const MOTION_QUERY = "(prefers-reduced-motion: no-preference)";
// 横に並んだ実演が一度に見えたとき、左から順に始める間隔。
const STAGGER_MS = 500;

export type LandingMottoGridProps = {
  items: readonly { title: string; prevents: string }[];
};

/** 流儀の一覧。実演は見えた時に 1 回だけ動き、動きを減らす設定では止まった絵を見せる。 */
export function LandingMottoGrid({ items }: LandingMottoGridProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [motion, setMotion] = useState(false);
  const [near, setNear] = useState(false);
  const [started, setStarted] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(MOTION_QUERY);
    const update = () => setMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof IntersectionObserver === "undefined") return;
    const root = list.closest("[data-testid='landing-scroll']");
    const cards = Array.from(list.children);
    const timers: ReturnType<typeof setTimeout>[] = [];
    // 1 画面ぶん手前で、実演を読み込む。
    const loader = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        loader.disconnect();
      },
      { root, rootMargin: "100% 0px" },
    );
    loader.observe(list);
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries.filter((entry) => entry.isIntersecting);
        shown.forEach((entry, order) => {
          observer.unobserve(entry.target);
          const index = cards.indexOf(entry.target);
          timers.push(
            setTimeout(
              () => setStarted((before) => new Set(before).add(index)),
              order * STAGGER_MS,
            ),
          );
        });
      },
      { root, threshold: 0.6 },
    );
    for (const card of cards) observer.observe(card);
    return () => {
      loader.disconnect();
      observer.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);

  const statusOf = (index: number): MottoDemoStatus =>
    !motion ? "still" : started.has(index) ? "play" : "wait";

  return (
    <ul ref={listRef} className={styles.grid}>
      {items.map(({ title, prevents }, index) => (
        <li key={title} className={styles.card}>
          <div className={styles.demo} data-kind={KINDS[index]}>
            {near ? (
              <LandingMottoDemo
                kind={KINDS[index]}
                status={statusOf(index)}
                label={title}
              />
            ) : null}
          </div>
          <h3 className={styles.title}>{title}</h3>
          <p className={styles.prevents}>{prevents}</p>
        </li>
      ))}
    </ul>
  );
}
