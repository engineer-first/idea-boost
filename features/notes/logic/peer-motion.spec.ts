import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPeerMotion, PEER_MOTION_MS } from "./peer-motion";

const FRAME = 1000 / 60;

/** 画面のコマと時計を手で進める。 */
function clock() {
  let now = 1000;
  let pending: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    pending.push(callback),
  );
  vi.stubGlobal("cancelAnimationFrame", () => {
    pending = [];
  });
  vi.spyOn(performance, "now").mockImplementation(() => now);
  return {
    wait(ms: number) {
      now += ms;
    },
    frame(waited = 0) {
      now += FRAME - waited;
      const callbacks = pending;
      pending = [];
      for (const callback of callbacks) callback(now);
      return callbacks.length;
    },
  };
}
const to = (x: number, y = 0) => new Map([["a", { x, y }]]);

let time: ReturnType<typeof clock>;
beforeEach(() => {
  time = clock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ほかの人のカーソルをつなぐ", () => {
  it("相手が一定の速さで動けば、見える速さも一定で、止まるコマが無い", () => {
    const motion = createPeerMotion(() => {});
    motion.aim(to(0));
    const seen: number[] = [];
    let elapsed = 0;
    let nextMessage = 40;
    for (let i = 0; i < 60; i += 1) {
      // 40ms ごとに、その時点の位置（1ms に 1px）が、コマの途中で届く。
      let waited = 0;
      if (nextMessage < elapsed + FRAME) {
        waited = nextMessage - elapsed;
        time.wait(waited);
        motion.aim(to(nextMessage));
        nextMessage += 40;
      }
      time.frame(waited);
      elapsed += FRAME;
      seen.push(motion.position("a")?.x ?? 0);
    }
    const steps = seen.slice(20).map((x, i) => x - seen[i + 19]);
    expect(Math.min(...steps)).toBeGreaterThan(FRAME * 0.95);
    expect(Math.max(...steps)).toBeLessThan(FRAME * 1.05);
  });

  it("止まったら、決まった時間で届いた位置へぴったり着き、コマを使うのをやめる", () => {
    const onFrame = vi.fn();
    const motion = createPeerMotion(onFrame);
    motion.aim(to(0));
    motion.aim(to(100, 50));
    for (let ms = 0; ms <= PEER_MOTION_MS; ms += FRAME) time.frame();
    expect(motion.position("a")).toEqual({ x: 100, y: 50 });
    time.frame();
    const calls = onFrame.mock.calls.length;
    expect(time.frame()).toBe(0);
    expect(onFrame).toHaveBeenCalledTimes(calls);
  });

  it("溜まった位置が一度に届いても、跡をたどらず最後の位置へまっすぐ向かう", () => {
    const motion = createPeerMotion(() => {});
    motion.aim(to(0));
    for (const x of [500, -300, 900, 100]) motion.aim(to(x));
    time.frame();
    const x = motion.position("a")?.x ?? 0;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(100);
  });

  it("長く詰まって多くの位置が一度に届いても、着くのが溜まった数だけ遅れない", () => {
    const motion = createPeerMotion(() => {});
    motion.aim(to(0));
    for (let i = 1; i <= 25; i += 1) motion.aim(to(i * 40));
    for (let ms = 0; ms < 160; ms += FRAME) time.frame();
    expect(motion.position("a")).toEqual({ x: 1000, y: 0 });
  });

  it("相手の端末がとても重く、間が 190ms ずつ空いても、次が届く前に止まらない", () => {
    const motion = createPeerMotion(() => {});
    motion.aim(to(0));
    const seen: number[] = [];
    // 190ms ごとに 190px。間を 11 コマと端数に割る。
    for (let i = 1; i <= 20; i += 1) {
      for (let j = 0; j < 11; j += 1) {
        time.frame();
        seen.push(motion.position("a")?.x ?? Number.NaN);
      }
      time.wait(190 - 11 * FRAME);
      motion.aim(to(i * 190));
    }
    const steps = seen.slice(1).map((x, i) => x - seen[i]);
    // 送る間隔の見積もりが落ち着いた後半だけを見る。
    expect(Math.min(...steps.slice(110))).toBeGreaterThan(2);
  });

  it("初めての物は、届いた位置に出す", () => {
    const motion = createPeerMotion(() => {});
    motion.aim(to(100));
    expect(motion.position("a")).toEqual({ x: 100, y: 0 });
  });

  it("動きを減らす設定では、届いた位置へすぐ移す", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const motion = createPeerMotion(() => {});
    motion.aim(to(0));
    motion.aim(to(100));
    expect(motion.position("a")).toEqual({ x: 100, y: 0 });
  });

  it("一覧から外れた物は忘れる", () => {
    const motion = createPeerMotion(() => {});
    motion.aim(to(100));
    motion.aim(new Map());
    expect(motion.position("a")).toBeUndefined();
  });
});
