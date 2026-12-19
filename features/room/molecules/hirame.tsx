"use client";

import { useEffect, useId, useRef } from "react";
import styles from "./hirame.module.css";

export type HirameProps = {
  className?: string;
  /** 目の表情。happy は、決まった瞬間に少しにっこりする。 */
  mood?: "idle" | "happy";
  /** 瞳でカーソルを追うか。 */
  watching?: boolean;
  /** さかさまに置いているか。画面で見た向きに、瞳の動きとにっこりの弧を合わせる。 */
  upsideDown?: boolean;
};

const FIN_PATH =
  "M138 82Q146.9 87.4 135.4 91.3Q141 97.8 127.8 99.8Q129.6 106.9 115.9 106.9Q113.8 113.9 100.6 112Q94.7 118.4 83.1 114.7Q74 120 64.9 114.7Q53.3 118.4 47.4 112Q34.2 113.9 32.1 106.9Q18.4 106.9 20.2 99.8Q7 97.8 12.6 91.3Q1.1 87.4 10 82Q1.1 76.6 12.6 72.7Q7 66.2 20.2 64.2Q18.4 57.1 32.1 57.1Q34.2 50.1 47.4 52Q53.3 45.6 64.9 49.3Q74 44 83.1 49.3Q94.7 45.6 100.6 52Q113.8 50.1 115.9 57.1Q129.6 57.1 127.8 64.2Q141 66.2 135.4 72.7Q146.9 76.6 138 82Z";

// 頭の左右に並ぶ目。少し大きさと高さを変え、平たい体の上に寄せる。
const EYES = [
  { x: 46, y: 39, r: 18.5, lid: "#5a9ffa" },
  { x: 93, y: 35, r: 17, lid: "#559bf9" },
] as const;

// 瞳が白目の中で動ける幅（viewBox の単位）と、視線の端まで振れる距離（px）。
const PUPIL_TRAVEL = 4.6;
const FULL_GLANCE_PX = 240;
// 位置の測り直しは、盤面を動かす間に寸法の計算を繰り返させないよう間をあける。
const REMEASURE_MS = 1000;

/** カーソルの方へ瞳を寄せる。毎回の描画を通さず、瞳の 2 つの要素だけを動かす。 */
function useGlance(enabled: boolean, upsideDown: boolean) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (
      !svg ||
      !enabled ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let frame = 0;
    let measuredAt = Number.NEGATIVE_INFINITY;
    let center = { x: 0, y: 0 };
    let pointer = { x: 0, y: 0 };
    const look = () => {
      frame = 0;
      const now = performance.now();
      if (now - measuredAt > REMEASURE_MS) {
        const box = svg.getBoundingClientRect();
        center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        measuredAt = now;
      }
      const dx = pointer.x - center.x;
      const dy = pointer.y - center.y;
      const reach = PUPIL_TRAVEL / Math.max(Math.hypot(dx, dy), FULL_GLANCE_PX);
      const sign = upsideDown ? -1 : 1;
      const move = `translate(${(dx * reach * sign).toFixed(2)}px, ${(dy * reach * sign).toFixed(2)}px)`;
      for (const pupil of svg.querySelectorAll<SVGGElement>("[data-pupil]"))
        pupil.style.transform = move;
    };
    const onPointerMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (frame === 0) frame = requestAnimationFrame(look);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [enabled, upsideDown]);
  return ref;
}

function Eye({
  eye: { x, y, r, lid },
  happy,
  upsideDown,
}: {
  eye: (typeof EYES)[number];
  happy: boolean;
  upsideDown: boolean;
}) {
  if (happy) {
    // さかさまでも、画面では山なりの「にっこり」に見えるよう弧を返す。
    const bend = upsideDown ? -1 : 1;
    return (
      <path
        d={`M${x - r * 0.75} ${y + r * 0.28 * bend}q${r * 0.75} ${-r * 1.1 * bend} ${r * 1.5} 0`}
        fill="none"
        stroke="#14213a"
        strokeWidth={r * 0.3}
        strokeLinecap="round"
      />
    );
  }
  const pupil = r * 0.7;
  const lidY = y - r * 0.66;
  const lidHalf = r * 0.75;
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#fff" />
      <g data-pupil className={styles.pupil}>
        <circle cx={x} cy={y} r={pupil} fill="#1d3f86" />
        <circle cx={x} cy={y} r={pupil * 0.66} fill="#14213a" />
        <circle
          cx={x + pupil * 0.34}
          cy={y - pupil * 0.36}
          r={pupil * 0.34}
          fill="#fff"
        />
        <circle
          cx={x - pupil * 0.36}
          cy={y + pupil * 0.38}
          r={pupil * 0.17}
          fill="#fff"
          opacity={0.85}
        />
      </g>
      <path
        d={`M${x - lidHalf} ${lidY}A${r + 0.6} ${r + 0.6} 0 0 1 ${x + lidHalf} ${lidY}Z`}
        fill={lid}
      />
    </g>
  );
}

/** Idea Boost の案内役「ひらめ」。装飾なので読み上げには出さない。 */
export function Hirame({
  className,
  mood = "idle",
  watching = true,
  upsideDown = false,
}: HirameProps) {
  const id = useId();
  const happy = mood === "happy";
  const ref = useGlance(watching && !happy, upsideDown);
  return (
    <svg
      ref={ref}
      viewBox="0 0 160 124"
      aria-hidden="true"
      focusable="false"
      data-testid="hirame"
      data-mood={mood}
      className={className}
    >
      <defs>
        <radialGradient id={`${id}body`} cx=".38" cy=".18" r=".95">
          <stop stopColor="#8ec5ff" />
          <stop offset=".5" stopColor="#4c97fb" />
          <stop offset="1" stopColor="#2468e0" />
        </radialGradient>
        <radialGradient id={`${id}fin`} cx=".5" cy=".4" r=".62">
          <stop offset=".7" stopColor="#7db6ff" />
          <stop offset="1" stopColor="#c4e0ff" />
        </radialGradient>
        <linearGradient id={`${id}tail`} x1="0" x2="1">
          <stop stopColor="#4c97fb" />
          <stop offset="1" stopColor="#bddcff" />
        </linearGradient>
      </defs>
      <path
        d="M130 76C142 66 150 52 157 56c5 4-2 14-2 22s7 19 1 23c-8 4-16-10-28-16Z"
        fill={`url(#${id}tail)`}
      />
      <path d={FIN_PATH} fill={`url(#${id}fin)`} />
      <path
        d="M14 84C14 54 42 46 74 46s60 12 60 38c0 22-28 31-60 31S14 106 14 84Z"
        fill={`url(#${id}body)`}
      />
      <g transform="translate(-9 0)">
        <circle cx="46" cy="40" r="24" fill="#63a8fd" />
        <circle cx="93" cy="36" r="22" fill="#5ca2fc" />
        <path
          d="M40 58q30 14 58-4"
          fill="none"
          stroke="#63a8fd"
          strokeWidth="18"
          strokeLinecap="round"
        />
        {EYES.map((eye) => (
          <Eye key={eye.x} eye={eye} happy={happy} upsideDown={upsideDown} />
        ))}
        <ellipse cx="35" cy="75" rx="8" ry="5" fill="#ff8da6" opacity=".72" />
        <ellipse
          cx="101"
          cy="71"
          rx="9"
          ry="5.6"
          fill="#ff8da6"
          opacity=".72"
        />
        <path
          d="M58.3 71q3.85 5.5 7.7 0q3.85 5.5 7.7 0"
          fill="none"
          stroke="#14213a"
          strokeWidth="2.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <g fill="#fff">
        <circle cx="112" cy="90" r="5" opacity=".22" />
        <circle cx="96" cy="99" r="3.5" opacity=".22" />
        <circle cx="42" cy="97" r="4" opacity=".22" />
        <ellipse cx="70" cy="55" rx="8" ry="3" opacity=".35" />
      </g>
    </svg>
  );
}
