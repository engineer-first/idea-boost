"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import styles from "./landing-demo.module.css";
import type { LandingDemoKind, LandingDemoStatus } from "./landing-demos";

// ルームの本物の部品は重いので、最初の表示には含めず、場面が近づいてから読み込む。
const LandingDemoPicture = dynamic(
  () => import("./landing-demos").then((module) => module.LandingDemoPicture),
  { ssr: false },
);

const MOTION_QUERY = "(prefers-reduced-motion: no-preference)";
// 3 分の 1 が見えたら動かし、すっかり外れたら止める。
const START_RATIO = 0.34;

export type LandingDemoProps = {
  kind: LandingDemoKind;
  /** 実演の絵の読み上げの名前。 */
  label: string;
};

/** 実演の置き場。画面に見えている間だけ繰り返し動き、動きを減らす設定では止まった絵を見せる。 */
export function LandingDemo({ kind, label }: LandingDemoProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [motion, setMotion] = useState(false);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(MOTION_QUERY);
    const update = () => setMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || typeof IntersectionObserver === "undefined") return;
    const root = frame.closest("[data-testid='landing-scroll']");
    // 1 画面ぶん手前で、実演を読み込む。
    const loader = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        loader.disconnect();
      },
      { root, rootMargin: "100% 0px" },
    );
    const player = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry.intersectionRatio >= START_RATIO) setVisible(true);
        else if (!entry.isIntersecting) setVisible(false);
      },
      { root, threshold: [0, START_RATIO] },
    );
    loader.observe(frame);
    player.observe(frame);
    return () => {
      loader.disconnect();
      player.disconnect();
    };
  }, []);

  const status: LandingDemoStatus = !motion
    ? "still"
    : visible
      ? "play"
      : "wait";
  return (
    <div
      ref={frameRef}
      className={styles.demo}
      data-kind={kind}
      data-status={status}
    >
      {near ? (
        <LandingDemoPicture kind={kind} status={status} label={label} />
      ) : null}
    </div>
  );
}
