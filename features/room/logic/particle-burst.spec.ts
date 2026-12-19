import { afterEach, describe, expect, it, vi } from "vitest";
import {
  appendParticles,
  createBurst,
  createRing,
  emitParticles,
  PARTICLE_LIMIT,
  stepParticles,
} from "./particle-burst";

const burst = (count: number) =>
  createBurst({
    x: 100,
    y: 100,
    count,
    speed: 200,
    size: 10,
    life: 1,
    shapes: [{ kind: "paper", color: "red" }],
  });

function stubMotion(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: reduced })),
  );
}

const surface = () => document.querySelector("[data-particle-burst]");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("しぶきと紙吹雪", () => {
  it("粒は動いて、寿命が来たら消える", () => {
    const [before] = burst(1);
    const [after] = stepParticles([before], 0.1);
    expect([after.x, after.y]).not.toEqual([before.x, before.y]);
    expect(stepParticles(burst(20), 1)).toEqual([]);
  });

  it("上へ飛ばす指定では、下へ飛び出さない", () => {
    const particles = createBurst({
      x: 0,
      y: 0,
      count: 50,
      speed: 100,
      size: 10,
      life: 1,
      upward: true,
      shapes: [{ kind: "paper", color: "red" }],
    });
    expect(particles.every(({ vy }) => vy < 0)).toBe(true);
  });

  it("右の端を決めると、どの粒も角まで越えずに跳ね返る", () => {
    let particles = createBurst({
      x: 95,
      y: 0,
      count: 60,
      speed: 900,
      size: 20,
      life: 1,
      maxX: 100,
      shapes: [{ kind: "paper", color: "red" }],
    });
    let bounced = false;
    for (let frame = 0; frame < 60; frame++) {
      particles = stepParticles(particles, 1 / 60);
      for (const { x, vx, size } of particles) {
        expect(x + size * Math.SQRT1_2).toBeLessThanOrEqual(100);
        bounced ||= vx < 0;
      }
    }
    expect(bounced).toBe(true);
  });

  it("何度重ねても、同時に描く粒は上限を超えず、新しい粒を残す", () => {
    const ring = createRing(0, 0, 10, "blue");
    const particles = appendParticles(burst(PARTICLE_LIMIT * 3), [ring]);
    expect(particles).toHaveLength(PARTICLE_LIMIT);
    expect(particles.at(-1)).toBe(ring);
  });

  it("動きを減らす設定では何も描かない", () => {
    stubMotion(true);
    emitParticles(burst(5));
    expect(surface()).toBeNull();
  });

  it("操作を遮らない1枚だけを重ね、粒が消えたら片付ける", () => {
    stubMotion(false);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
      frames.push(frame),
    );
    const context = new Proxy(
      {},
      { get: () => vi.fn(), set: () => true },
    ) as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as never,
    );
    emitParticles(burst(5));
    emitParticles(burst(5));
    expect(document.querySelectorAll("[data-particle-burst]")).toHaveLength(1);
    expect(surface()).toHaveStyle({ pointerEvents: "none" });
    expect(surface()).toHaveAttribute("aria-hidden", "true");
    let now = performance.now();
    for (let index = 0; index < 60 && frames.length > 0; index++) {
      now += 40;
      frames.shift()?.(now);
    }
    expect(surface()).toBeNull();
    expect(frames).toHaveLength(0);
  });
});
