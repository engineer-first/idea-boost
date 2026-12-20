// リアクションのしぶきと、決定の紙吹雪を描く。1枚の canvas にまとめ、粒がある間だけ置く。
// 盤面の要素を増やさず、React の描画もやり直さない。

/** 同時に描く粒の上限。大人数の連打でも描画の重さを増やさない。 */
export const PARTICLE_LIMIT = 180;

type ParticleShape =
  | { kind: "image"; image: HTMLImageElement }
  | { kind: "paper"; color: string }
  | { kind: "ring"; color: string };

export type Particle = {
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  spin: number;
  /** 経過と寿命（秒）。 */
  age: number;
  life: number;
  gravity: number;
  drag: number;
  /** 粒の右端が越えない位置（px）。当たったら跳ね返る。 */
  maxX?: number;
};

export type BurstOptions = {
  x: number;
  y: number;
  count: number;
  /** 飛び出す速さ（px/秒）。 */
  speed: number;
  size: number;
  life: number;
  shapes: readonly ParticleShape[];
  gravity?: number;
  /** 上へだけ飛ばす。 */
  upward?: boolean;
  maxX?: number;
};

export function createBurst(
  options: BurstOptions,
  random: () => number = Math.random,
): Particle[] {
  const between = (min: number, max: number) => min + random() * (max - min);
  if (options.shapes.length === 0) return [];
  return Array.from({ length: options.count }, (_, index) => {
    const angle = options.upward
      ? between(-Math.PI * 0.82, -Math.PI * 0.18)
      : between(0, Math.PI * 2);
    const speed = between(options.speed * 0.5, options.speed);
    return {
      shape: options.shapes[index % options.shapes.length],
      x: options.x,
      y: options.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: between(options.size * 0.7, options.size),
      rotation: between(-0.5, 0.5),
      spin: between(-4, 4),
      age: 0,
      life: between(options.life * 0.7, options.life),
      gravity: options.gravity ?? 500,
      drag: 2,
      maxX: options.maxX,
    };
  });
}

/** 広がって消える輪。size は最後の半径。 */
export function createRing(
  x: number,
  y: number,
  size: number,
  color: string,
): Particle {
  return {
    shape: { kind: "ring", color },
    x,
    y,
    vx: 0,
    vy: 0,
    size,
    rotation: 0,
    spin: 0,
    age: 0,
    life: 0.6,
    gravity: 0,
    drag: 0,
  };
}

export function stepParticles(
  particles: readonly Particle[],
  seconds: number,
): Particle[] {
  return particles.flatMap((particle) => {
    const age = particle.age + seconds;
    if (age >= particle.life) return [];
    const slow = Math.exp(-particle.drag * seconds);
    let vx = particle.vx * slow;
    const vy = particle.vy * slow + particle.gravity * seconds;
    let x = particle.x + vx * seconds;
    // 回っても角がはみ出さないよう、対角線の半分（0.71倍）を空ける。
    const limit = (particle.maxX ?? Infinity) - particle.size * 0.71;
    if (x > limit) {
      x = limit;
      vx = -Math.abs(vx);
    }
    return [
      {
        ...particle,
        age,
        vx,
        vy,
        x,
        y: particle.y + vy * seconds,
        rotation: particle.rotation + particle.spin * seconds,
      },
    ];
  });
}

/** 上限を超えたら古い粒から捨てる。 */
export function appendParticles(
  current: readonly Particle[],
  added: readonly Particle[],
): Particle[] {
  return [...current, ...added].slice(-PARTICLE_LIMIT);
}

/** 動きを減らす設定と、設定を調べられない環境では動かさない。 */
export function canPlayMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

let particles: Particle[] = [];
let canvas: HTMLCanvasElement | null = null;

export function emitParticles(added: readonly Particle[]): void {
  if (added.length === 0 || !canPlayMotion()) return;
  particles = appendParticles(particles, added);
  if (canvas) return;
  const surface = document.createElement("canvas");
  const context = surface.getContext("2d");
  if (!context) {
    particles = [];
    return;
  }
  surface.setAttribute("aria-hidden", "true");
  surface.dataset.particleBurst = "";
  // 付箋より上、盤面の道具（z-index 39 以上）より下に置く。
  surface.style.cssText =
    "position:fixed;inset:0;width:100%;height:100%;z-index:35;pointer-events:none";
  document.body.append(surface);
  canvas = surface;
  let previous = performance.now();

  const draw = (now: number): void => {
    // 裏のタブから戻ったときに、一気に飛ばさない。
    const seconds = Math.min(0.04, Math.max(0, now - previous) / 1000);
    previous = now;
    particles = stepParticles(particles, seconds);
    if (particles.length === 0) {
      surface.remove();
      canvas = null;
      return;
    }
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const particle of particles) drawParticle(context, particle);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

function drawParticle(
  context: CanvasRenderingContext2D,
  { shape, x, y, size, rotation, age, life }: Particle,
): void {
  const progress = age / life;
  if (shape.kind === "ring") {
    context.globalAlpha = (1 - progress) * 0.8;
    context.lineWidth = 5 * (1 - progress) + 1;
    context.strokeStyle = shape.color;
    context.beginPath();
    context.arc(
      x,
      y,
      size * (0.35 + 0.65 * (1 - (1 - progress) ** 3)),
      0,
      Math.PI * 2,
    );
    context.stroke();
    return;
  }
  context.globalAlpha = progress < 0.6 ? 1 : (1 - progress) / 0.4;
  context.save();
  context.translate(x, y);
  context.rotate(rotation);
  if (shape.kind === "image") {
    // 読み込めなかった画像を渡すと例外になるため、描けるものだけ描く。
    if (shape.image.complete && shape.image.naturalWidth > 0)
      context.drawImage(shape.image, -size / 2, -size / 2, size, size);
  } else {
    // 紙がひらひら裏返るように、縦だけ縮めて戻す。
    context.scale(1, Math.cos(age * 9 + rotation));
    context.fillStyle = shape.color;
    context.fillRect(-size / 2, -size / 3, size, size * 0.62);
  }
  context.restore();
}
