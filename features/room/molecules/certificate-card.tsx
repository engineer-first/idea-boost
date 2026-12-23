"use client";

import { useEffect, useRef } from "react";
import {
  CERTIFICATE_SIZE,
  type CertificateContent,
  type CertificateLayer,
  paintCertificate,
} from "../logic/certificate-image";
import {
  animate,
  attachTilt,
  prefersReducedMotion,
} from "../logic/decided-card-motion";
import styles from "./certificate-card.module.css";

// 奥から順。foil は箔の型なので、虹色の面と組にして別に重ねる。
const LAYERS = ["back", "foil", "figure", "text"] as const;

export type CertificateCardProps = {
  content: CertificateContent;
  /** 等倍（320×448）からの倍率。 */
  scale: number;
  /** 読み上げの名前。 */
  label: string;
  /** 触れるようになったか。なった時に 1 度だけ光が走り、触ると傾いて箔が動く。 */
  active: boolean;
};

/** アイデア出しをやりきった証明書。層を分けて描き、傾きに合わせて奥行きと箔の光を付ける。 */
export function CertificateCard({
  content,
  scale,
  label,
  active,
}: CertificateCardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const sweepRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<
    Partial<Record<CertificateLayer, HTMLCanvasElement | null>>
  >({});

  useEffect(() => {
    const pixels = scale * Math.min(3, Math.max(2, window.devicePixelRatio));
    for (const layer of LAYERS) {
      const canvas = canvasRefs.current[layer];
      if (canvas)
        paintCertificate(canvas, content, [layer], pixels).catch(
          (error: unknown) => {
            console.error("[証明書の描画失敗]", error);
          },
        );
    }
  }, [content, scale]);

  useEffect(() => {
    if (!active || !rootRef.current || !cardRef.current) return;
    if (prefersReducedMotion()) return;
    if (sweepRef.current)
      void animate(
        sweepRef.current,
        [
          { transform: "translateX(-140%) skewX(-18deg)", opacity: 1 },
          { transform: "translateX(310%) skewX(-18deg)", opacity: 1 },
        ],
        { duration: 1100, easing: "cubic-bezier(.3,.6,.3,1)" },
      );
    return attachTilt(rootRef.current, cardRef.current, 13);
  }, [active]);

  const layer = (name: CertificateLayer) => (
    <canvas
      ref={(element) => {
        canvasRefs.current[name] = element;
      }}
      className={styles[name]}
    />
  );
  return (
    <div
      ref={rootRef}
      role="img"
      aria-label={label}
      aria-hidden={!active || undefined}
      className={styles.root}
      style={{
        width: CERTIFICATE_SIZE.width * scale,
        height: CERTIFICATE_SIZE.height * scale,
      }}
    >
      <div ref={cardRef} className={styles.card}>
        <div className={styles.face}>
          {layer("back")}
          <div className={styles.shimmer}>
            <div className={styles.spectrum} />
            {layer("foil")}
          </div>
          {layer("figure")}
          {layer("text")}
          <div className={styles.glare} />
          <div ref={sweepRef} className={styles.sweep} />
        </div>
      </div>
    </div>
  );
}
