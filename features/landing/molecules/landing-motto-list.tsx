"use client";

import dynamic from "next/dynamic";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import styles from "./landing-motto.module.css";
import type { MottoDemoKind, MottoDemoStatus } from "./landing-motto-demos";

// ルームの本物の部品は重いので、最初の表示には含めず、場面が近づいてから読み込む。
const LandingMottoDemo = dynamic(
  () =>
    import("./landing-motto-demos").then((module) => module.LandingMottoDemo),
  { ssr: false },
);

const KINDS: readonly MottoDemoKind[] = ["write", "share", "vote", "deadline"];
const MOTION_QUERY = "(prefers-reduced-motion: no-preference)";

export type LandingMottoListProps = {
  /** 目次の読み上げの名前。 */
  label: string;
  /** 流儀の見出し。書く・共有・投票・締め切りの順。 */
  items: readonly string[];
  voting: string;
  revealed: string;
};

/**
 * 流儀の一覧と実演。広い画面では左の一覧を留め、右で読んでいる 1 つだけを強く見せる。
 * 実演は画面の中央に来た時に 1 回だけ動く。動きを減らす設定では、止まった絵を見せる。
 */
export function LandingMottoList({
  label,
  items,
  voting,
  revealed,
}: LandingMottoListProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const [current, setCurrent] = useState(0);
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
    const rows = Array.from(list.children);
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
    // 画面の高さの中ほどの線にかかった 1 つを、今の流儀とする。
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = rows.indexOf(entry.target);
          setCurrent(index);
          setStarted((before) =>
            before.has(index) ? before : new Set(before).add(index),
          );
        }
      },
      {
        root,
        rootMargin: "-55% 0px -45% 0px",
      },
    );
    for (const row of rows) observer.observe(row);
    return () => {
      loader.disconnect();
      observer.disconnect();
    };
  }, []);

  function goTo(event: MouseEvent, index: number): void {
    const row = listRef.current?.children[index];
    if (!row) return;
    event.preventDefault();
    row.scrollIntoView({
      block: "center",
      behavior: motion ? "smooth" : "auto",
    });
  }

  const statusOf = (index: number): MottoDemoStatus =>
    !motion ? "still" : started.has(index) ? "play" : "wait";

  return (
    <div className={styles.columns}>
      <nav className={styles.toc} aria-label={label}>
        {items.map((item, index) => (
          <a
            key={item}
            href={`#landing-motto-${index + 1}`}
            className={styles.tocLink}
            aria-current={index === current ? "true" : undefined}
            onClick={(event) => goTo(event, index)}
          >
            {item}
          </a>
        ))}
      </nav>
      <ol ref={listRef} className={styles.list}>
        {items.map((item, index) => (
          <li
            key={item}
            id={`landing-motto-${index + 1}`}
            className={styles.item}
          >
            <h3 className={styles.itemTitle}>{item}</h3>
            <div className={styles.demo} data-kind={KINDS[index]}>
              {near ? (
                <LandingMottoDemo
                  kind={KINDS[index]}
                  status={statusOf(index)}
                  label={item}
                  voting={voting}
                  revealed={revealed}
                />
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
