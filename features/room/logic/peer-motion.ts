// ほかの人のカーソルを、届いた位置から毎コマなめらかにつなぐ。
// 位置は約 40ms ごとに届く。CSS の transition だと、届くたびに速さが最初からやり直しになって脈打ち、
// 盤面を動かしたときもカーソルだけ遅れて流れる。ここでは盤面の座標で、今見えている位置から届いた
// 位置まで、決まった時間で等速に動かす。付箋は数が多く毎コマ描き直すと重いので、CSS の等速でつなぐ
// （room-board-canvas.tsx の positionTransition）。

export type MotionPoint = { x: number; y: number };

/**
 * 届いた位置へ着くまでの時間。見える遅れはこの長さになる。
 * 送る間隔（40ms）より長くし、届く間隔が揺れても途中で止まりにくくする。
 */
export const PEER_MOTION_MS = 60;

type Leg = { from: MotionPoint; to: MotionPoint; startedAt: number };

function at(leg: Leg, now: number): MotionPoint {
  const progress = Math.min(
    1,
    Math.max(0, (now - leg.startedAt) / PEER_MOTION_MS),
  );
  if (progress === 1) return leg.to;
  return {
    x: leg.from.x + (leg.to.x - leg.from.x) * progress,
    y: leg.from.y + (leg.to.y - leg.from.y) * progress,
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * 動く物の一覧（id → 目指す位置）を受け取り、今見せる位置を返す。
 * 動いている間だけ、描くコマごとに 1 回 onFrame を呼ぶ。
 */
export function createPeerMotion(onFrame: () => void) {
  const legs = new Map<string, Leg>();
  let frame: number | null = null;
  // コマの中では同じ時刻で読む。
  let now = 0;

  const moving = () =>
    [...legs.values()].some((leg) => now - leg.startedAt < PEER_MOTION_MS);
  const tick = (time: number) => {
    frame = null;
    now = Math.max(now, time);
    onFrame();
    schedule();
  };
  function schedule() {
    if (frame === null && moving()) frame = requestAnimationFrame(tick);
  }

  return {
    /** 目指す位置を置き換える。一覧に無い物は忘れ、初めての物は目指す位置に置く。 */
    aim(targets: ReadonlyMap<string, MotionPoint>) {
      const receivedAt = performance.now();
      const jump = prefersReducedMotion();
      for (const id of legs.keys()) if (!targets.has(id)) legs.delete(id);
      for (const [id, to] of targets) {
        const leg = legs.get(id);
        if (leg && leg.to.x === to.x && leg.to.y === to.y) continue;
        const from = jump
          ? to
          : leg
            ? // コマの途中で届くので、描いた時点でなく届いた時点の位置から続ける。
              at(leg, receivedAt)
            : to;
        const still = from.x === to.x && from.y === to.y;
        legs.set(id, {
          from,
          to,
          startedAt: still ? Number.NEGATIVE_INFINITY : receivedAt,
        });
      }
      schedule();
    },
    /** 今見せる位置。知らない物は undefined。 */
    position(id: string): MotionPoint | undefined {
      const leg = legs.get(id);
      return leg && at(leg, now);
    },
    stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      legs.clear();
    },
  };
}
