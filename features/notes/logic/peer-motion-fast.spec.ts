// ほかの人がとても速く動かしたときの見え方の柵。背景と外してよい条件は docs/development/guardrails.md。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPeerMotion, type MotionPoint } from "./peer-motion";
import {
  arrivalsOf,
  DRAGS,
  type Drag,
  LINKS,
  type Link,
  type Motion,
  playMotion,
  problemsOf,
  qualityOf,
} from "./peer-motion.fixture";

const clock = { now: 0, frame: () => {} };

beforeEach(() => {
  let pending: FrameRequestCallback[] = [];
  clock.now = 1000;
  clock.frame = () => {
    const callbacks = pending;
    pending = [];
    for (const callback of callbacks) callback(clock.now);
  };
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    pending.push(callback),
  );
  vi.stubGlobal("cancelAnimationFrame", () => {
    pending = [];
  });
  vi.spyOn(performance, "now").mockImplementation(() => clock.now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 悪い見え方を並べる。コマの切れ目と届く時刻のずれを変えて、いちばん悪い回を見る。 */
function problems(createMotion: () => Motion, drag: Drag, link: Link) {
  const arrivals = arrivalsOf(drag, link);
  const found = [0, 4, 8, 12].flatMap((offset) =>
    problemsOf(
      qualityOf(drag, playMotion(createMotion, clock, drag, arrivals, offset)),
      link.limits,
    ),
  );
  return [...new Set(found)];
}

const cases = Object.entries(LINKS).flatMap(([linkName, link]) =>
  Object.entries(DRAGS).map(([dragName, drag]) => ({
    linkName,
    dragName,
    link,
    drag,
  })),
);

describe("ほかの人がとても速く動かした付箋とカーソル", () => {
  it.each(cases)(
    "$linkName、$dragName の動きで、跳ねず・遅れず・飛ばず・行き過ぎない",
    ({ drag, link }) => {
      expect(problems(() => createPeerMotion(() => {}), drag, link)).toEqual(
        [],
      );
    },
  );
});

/** 届くたびに、今の位置から最新の位置へ duration で向かい直す動き。 */
function restarting(
  duration: number,
  ease: (t: number) => number,
  // 何 ms 分だけ先から始めるか。
  ahead = 0,
): () => Motion {
  return () => {
    let from: MotionPoint | null = null;
    let to: MotionPoint = { x: 0, y: 0 };
    let startedAt = 0;
    const position = () => {
      const t = Math.min(1, (clock.now - startedAt + ahead) / duration);
      const start = from ?? to;
      return { x: start.x + (to.x - start.x) * ease(t), y: 0 };
    };
    return {
      aim(targets) {
        const target = targets.get("note");
        if (!target || (from && target.x === to.x)) return;
        from = from ? position() : target;
        to = target;
        startedAt = clock.now;
      },
      position,
    };
  };
}
const linear = (t: number) => t;

describe("悪い動き方を見つけられるか", () => {
  it.each<[string, () => Motion]>([
    [
      // #2534 より前の動き。
      "100ms でだんだん遅くなりながら、最新の位置へ向かい直す",
      restarting(100, (t) => 1 - (1 - t) ** 3),
    ],
    [
      // #2534 の動き。
      "80ms の等速を 1 コマ先から始めて、最新の位置へ向かい直す",
      restarting(80, linear, 1000 / 60),
    ],
    // #2538 の動き。
    ["60ms の等速で、最新の位置へ向かい直す", restarting(60, linear)],
    ["つながずに届いた位置へ飛ばす", restarting(1, linear)],
    ["300ms かけて遅れて付いてくる", restarting(300, linear)],
    ["行き過ぎて戻る", restarting(120, (t) => t + Math.sin(t * Math.PI) * 0.5)],
  ])("%s は、速い動きのどこかで落ちる", (_, createMotion) => {
    const found = cases.flatMap(({ drag, link }) =>
      problems(createMotion, drag, link),
    );
    expect(found).not.toEqual([]);
  });

  it("行き過ぎは、行き過ぎた距離で見つける", () => {
    const overshooting = restarting(
      120,
      (t) => t + Math.sin(t * Math.PI) * 0.5,
    );
    expect(
      problems(overshooting, DRAGS.急停止, LINKS.そろった回線).join(),
    ).toContain("行き過ぎる");
  });
});
