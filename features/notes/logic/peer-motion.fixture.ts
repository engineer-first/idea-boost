// ほかの人が付箋を速く動かしたとき、見ている側でどう見えるかを数字にし、悪い見え方を見つける。
// 相手の手の動き（台本）→ 送る間隔と回線の揺れ → 届く時刻、を決まった値で作り、見えた位置と比べる。
// 動きの計算だけなら playMotion（Vitest）、実際の盤面なら scripts/perf/peer-motion-page.mjs で読む。

// 計測スクリプト（ブラウザの型が無い）からも読むので、peer-motion は import しない。
type MotionPoint = { x: number; y: number };

/** 手の動きが画面から読まれる間隔。送る値は最後に読まれた位置になる。 */
const POINTER_MS = 8;

type Leg = { to: number; ms: number; ease: "hand" | "constant" };
export type Drag = { startX: number; legs: Leg[]; release: boolean };
export type Arrival = { at: number; x: number; release?: boolean };
export type Sample = { at: number; note: number; cursor: number | null };

/** 相手の手の動き。距離は盤面の px。 */
export const DRAGS = {
  // 端から端まで一気に（いちばん速い所で約 7.5px/ms）。
  端から端まで: {
    startX: 100,
    legs: [{ to: 1300, ms: 300, ease: "hand" }],
    release: false,
  },
  // 急に折り返す。
  急な折り返し: {
    startX: 100,
    legs: [
      { to: 1100, ms: 240, ease: "hand" },
      { to: 200, ms: 240, ease: "hand" },
      { to: 1100, ms: 240, ease: "hand" },
      { to: 200, ms: 240, ease: "hand" },
    ],
    release: false,
  },
  // 速いまま急に止め、掴んだままでいる。
  急停止: {
    startX: 100,
    legs: [{ to: 1300, ms: 300, ease: "constant" }],
    release: false,
  },
  // 速いまま離す。
  離した瞬間: {
    startX: 100,
    legs: [{ to: 1300, ms: 300, ease: "constant" }],
    release: true,
  },
} satisfies Record<string, Drag>;

type Limits = {
  lagMs: number;
  wobblePx: number;
  leap: number;
  stalls: number;
  settleMs: number;
};
export type Link = {
  /** 送る間隔（ms）。軽い端末では contracts/board.ts の DRAG_BROADCAST_THROTTLE_MS。 */
  sendMs: number;
  /** 何通目かで決まる、いちばん速い回線からの遅れ（ms）。 */
  delay: (index: number) => number;
  /** 動きの計算だけを見るときに、超えたら悪い見え方とする値。 */
  limits: Limits;
};

/** 相手の端末と、間の回線。 */
export const LINKS = {
  そろった回線: {
    sendMs: 40,
    delay: () => 0,
    limits: { lagMs: 70, wobblePx: 15, leap: 1.15, stalls: 0, settleMs: 95 },
  },
  揺れる回線: {
    sendMs: 40,
    delay: (index: number) =>
      [0, 34, 8, 42, 16, 0, 27, 38, 4, 21][index % 10] ?? 0,
    limits: { lagMs: 100, wobblePx: 22, leap: 1.45, stalls: 0, settleMs: 125 },
  },
  相手の端末が重い: {
    sendMs: 66,
    delay: () => 0,
    limits: { lagMs: 100, wobblePx: 65, leap: 1.5, stalls: 2, settleMs: 125 },
  },
  // 130ms 届かず、その後に溜まった分がまとめて届く。止まるのは避けられないので、飛ばないことを見る。
  途中で詰まる回線: {
    sendMs: 40,
    delay: (index: number) => (index === 4 ? 130 : 0),
    limits: { lagMs: 180, wobblePx: 150, leap: 1.6, stalls: 7, settleMs: 160 },
  },
} satisfies Record<string, Link>;

const durationOf = (drag: Drag) =>
  drag.legs.reduce((sum, leg) => sum + leg.ms, 0);

/** 時刻 at の、相手の手元の位置。 */
export function truthAt(drag: Drag, at: number): number {
  let from = drag.startX;
  let left = Math.max(0, at);
  for (const leg of drag.legs) {
    if (left < leg.ms) {
      const t = left / leg.ms;
      const eased =
        leg.ease === "constant" ? t : t * t * t * (10 - 15 * t + 6 * t * t);
      return from + (leg.to - from) * eased;
    }
    left -= leg.ms;
    from = leg.to;
  }
  return from;
}

/** 見ている側に届く位置と時刻。WebSocket なので順番は入れ替わらない。 */
export function arrivalsOf(
  drag: Drag,
  { sendMs, delay }: Pick<Link, "sendMs" | "delay">,
): Arrival[] {
  const end = durationOf(drag);
  const read = (at: number) =>
    truthAt(drag, Math.floor(at / POINTER_MS) * POINTER_MS);
  const sent: Arrival[] = [];
  for (let at = 0; at < end; at += sendMs) sent.push({ at, x: read(at) });
  // 離すとすぐ確定を送る。掴んだままなら、次の送る番で止まった位置を送る。
  sent.push(
    drag.release
      ? { at: end, x: truthAt(drag, end), release: true }
      : { at: Math.ceil(end / sendMs) * sendMs, x: truthAt(drag, end) },
  );
  let last = 0;
  return sent.map((message, index) => {
    last = Math.max(last, message.at + delay(index));
    return { ...message, at: last };
  });
}

/** 見終わる時刻。止まった後の行き過ぎや寄せも見る。 */
export const endOf = (drag: Drag, arrivals: Arrival[]) =>
  Math.max(durationOf(drag), arrivals.at(-1)?.at ?? 0) + 600;

export type Quality = {
  /** 手の動きからの遅れ（ms）。形がいちばん重なる時間のずれ。 */
  lagMs: number;
  /** 遅れを差し引いても残る、手の動きとのずれ（px、二乗平均）。 */
  wobblePx: number;
  /** 速さのばらつき。手の動きに対する 1 コマの進みの比のばらつき（0 が一定）。 */
  unevenness: number;
  /** 1 コマの進みの最大 ÷ 手の動きのいちばん速い 1 コマ（1 を大きく超えると飛んで見える）。 */
  leap: number;
  /** 動いているはずの間に、ほぼ止まっていたコマの数。 */
  stalls: number;
  /** 手の動いた範囲の外へ出た距離（px）。 */
  overshootPx: number;
  /** 一方向の動きで、逆へ戻った距離（px）。折り返す動きでは 0。 */
  backPx: number;
  /** 手が止まってから、最後の位置に着くまで（ms）。 */
  settleMs: number;
};

const FRAME_MS = 1000 / 60;

/** 画面に出た位置を、手の動きと比べる。 */
export function qualityOf(
  drag: Drag,
  samples: readonly { at: number; x: number }[],
): Quality {
  const end = durationOf(drag);
  const residual = (lag: number) =>
    Math.sqrt(
      samples.reduce(
        (sum, { at, x }) => sum + (x - truthAt(drag, at - lag)) ** 2,
        0,
      ) / samples.length,
    );
  let lagMs = 0;
  for (let lag = 1; lag <= 400; lag += 1)
    if (residual(lag) < residual(lagMs)) lagMs = lag;

  let peak = 0;
  for (let at = 0; at < end; at += 2)
    peak = Math.max(
      peak,
      Math.abs(truthAt(drag, at + FRAME_MS) - truthAt(drag, at)),
    );
  const stops = [drag.startX, ...drag.legs.map((leg) => leg.to)];
  const [low, high] = [Math.min(...stops), Math.max(...stops)];
  const final = stops.at(-1) ?? drag.startX;
  const oneWay = drag.legs.length === 1;

  const ratios: number[] = [];
  let leap = 0;
  let stalls = 0;
  let backPx = 0;
  let furthest = drag.startX;
  let settleMs = 0;
  let overshootPx = 0;
  samples.forEach(({ at, x }, index) => {
    overshootPx = Math.max(overshootPx, low - x, x - high);
    if (Math.abs(x - final) > 2) settleMs = Math.max(0, at - end);
    if (oneWay) {
      furthest = Math.max(furthest, x);
      backPx = Math.max(backPx, furthest - x);
    }
    const previous = samples[index - 1];
    if (!previous) return;
    const frames = Math.max(1, (at - previous.at) / FRAME_MS);
    const step = (x - previous.x) / frames;
    leap = Math.max(leap, Math.abs(step) / peak);
    const expected =
      (truthAt(drag, at - lagMs) - truthAt(drag, previous.at - lagMs)) / frames;
    if (Math.abs(expected) < peak * 0.3) return;
    ratios.push(step / expected);
    if (Math.abs(step) < Math.abs(expected) * 0.15) stalls += 1;
  });
  const mean = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
  const unevenness = Math.sqrt(
    ratios.reduce((sum, ratio) => sum + (ratio - mean) ** 2, 0) / ratios.length,
  );
  const round = (value: number, digits = 0) =>
    Math.round(value * 10 ** digits) / 10 ** digits;
  return {
    lagMs,
    wobblePx: round(residual(lagMs)),
    unevenness: round(unevenness, 2),
    leap: round(leap, 2),
    stalls,
    overshootPx: round(overshootPx),
    backPx: round(backPx),
    settleMs: round(settleMs),
  };
}

/** 動いている間に、付箋とカーソルが離れていた距離（px、中央値）。同じ所を掴んでいるので 0 が正しい。 */
export function gapOf(samples: readonly Sample[]): number {
  const gaps = samples
    .filter(({ note }, index) => {
      const before = samples[index - 1];
      return before !== undefined && Math.abs(note - before.note) > 5;
    })
    .flatMap(({ note, cursor }) =>
      cursor === null ? [] : [Math.abs(note - cursor)],
    )
    .sort((a, b) => a - b);
  return Math.round(gaps[gaps.length >> 1] ?? 0);
}

/** 悪い見え方を、人が読める文で並べる。空なら良い。 */
export function problemsOf(quality: Quality, limits: Limits): string[] {
  const over = (label: string, value: number, limit: number) =>
    value > limit ? [`${label}: ${value}（上限 ${limit}）`] : [];
  return [
    ...over("遅れる ms", quality.lagMs, limits.lagMs),
    ...over("手の動きからずれる px", quality.wobblePx, limits.wobblePx),
    ...over("飛ぶ 倍", quality.leap, limits.leap),
    ...over("止まる コマ", quality.stalls, limits.stalls),
    ...over("着くのが遅い ms", quality.settleMs, limits.settleMs),
    ...over("行き過ぎる px", quality.overshootPx, 2),
    ...over("戻る px", quality.backPx, 2),
  ];
}

/** 動きの計算（createPeerMotion と同じ使い方）。 */
export type Motion = {
  aim(targets: ReadonlyMap<string, MotionPoint>): void;
  position(id: string): MotionPoint | undefined;
};

/**
 * 時計とコマを手で進め、画面なしで動きの計算だけを読む。何度回しても同じ結果になる。
 * 使う側で performance.now と requestAnimationFrame を clock に差し替えておく。
 */
export function playMotion(
  createMotion: () => Motion,
  clock: { now: number; frame: () => void },
  drag: Drag,
  arrivals: readonly Arrival[],
  // コマの切れ目と届く時刻のずれ（0〜16ms）。
  offset = 0,
): { at: number; x: number }[] {
  const startedAt = clock.now + 1000;
  const aim = (x: number) => motion.aim(new Map([["note", { x, y: 0 }]]));
  const motion = createMotion();
  aim(drag.startX);
  const samples: { at: number; x: number }[] = [];
  let next = 0;
  const end = endOf(drag, [...arrivals]);
  for (let at = offset; at < end; at += FRAME_MS) {
    for (; (arrivals[next]?.at ?? Infinity) <= at; next += 1) {
      clock.now = startedAt + (arrivals[next]?.at ?? 0);
      aim(arrivals[next]?.x ?? 0);
    }
    clock.now = startedAt + at;
    clock.frame();
    samples.push({ at, x: motion.position("note")?.x ?? Number.NaN });
  }
  return samples;
}
