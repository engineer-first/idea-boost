import { type Ref, useState } from "react";
import { Hirame } from "./hirame";
import styles from "./hirame-peek.module.css";

export type HiramePeekProps = {
  /** 話しに出ている（ほかの場所に居る）間は、ここから消える。いつも 1 匹だけにする。 */
  away: boolean;
  happy?: boolean;
  ref?: Ref<HTMLDivElement>;
};

/**
 * ステップの部品の裏から、さかさまに目だけのぞかせる。親を重なりの基準（isolate）にして、
 * 部品の箱より後ろに置く。位置は固定で、今のステップは指さない。
 */
export function HiramePeek({ away, happy = false, ref }: HiramePeekProps) {
  // 最初からのぞいているときは動かさず、話し終えた後だけ戻ってくる動きを付ける。
  const [hasLeft, setHasLeft] = useState(away);
  if (away && !hasLeft) setHasLeft(true);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="hirame-peek"
      data-state={away ? "away" : hasLeft ? "returning" : "peeking"}
      data-happy={happy || undefined}
      className={`${styles.peek} pointer-events-none absolute top-[calc(100%-2.125rem)] left-8 -z-10 w-20`}
    >
      <div className={styles.flight}>
        <div className={styles.duck}>
          <Hirame
            upsideDown
            watching={!away}
            mood={happy ? "happy" : "idle"}
            className="h-auto w-full rotate-180"
          />
        </div>
      </div>
    </div>
  );
}
