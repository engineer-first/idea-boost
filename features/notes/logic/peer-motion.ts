// ほかの人が動かす付箋とカーソルを、届いた位置から毎コマなめらかにつなぐ。
// 位置は約 40ms ごとに、揺れながら届く。届くたびに最新の位置へ向かい直すと、速い動きでは折り返しの角が
// 切れ、届くのが遅れた所で止まって次に飛ぶ。ここでは届いた位置を順に通る点として並べ、通る時刻を
// 送られた間隔にそろえ直してから、間を等速で進む。付箋とカーソルは同じ計算でつなぎ、離さない。

export type MotionPoint = { x: number; y: number };

/** 届いてから着くまでの時間。見える遅れはこの長さになる。送る間隔より長くし、次が届く前に止まらないようにする。 */
export const PEER_MOTION_MS = 60;
/** いちばん短い送る間隔（contracts/board.ts の DRAG_BROADCAST_THROTTLE_MS と、カーソルの CURSOR_SEND_INTERVAL_MS）。 */
const SEND_INTERVAL_MS = 40;
/** 相手の端末が重いと送る間隔は延びる。届いた間隔から、今の送る間隔を見積もる強さ（0〜1）。 */
const FOLLOW_INTERVAL = 0.3;
/** これより間が空いたら、止まっていたとみなす。 */
const REST_MS = 200;
/** 次の点へ着くまでの最短。遅れを取り戻すときも、手の動きの 1.7 倍より速く見せない。 */
const SHORTEST_LEG_MS = 24;
/** 届いてから着くまでの最長（送る間隔がもっと延びたときは、その分だけ長くする）。長く詰まった後も、遅れを残さず追い付く。 */
const LONGEST_MS = 150;
/** 着く時刻を、届いた時刻へ合わせ直す強さ（0〜1）。小さいほど回線の揺れが見えない。 */
const FOLLOW_ARRIVAL = 0.3;
/** これより短い間に続けて届いた位置は、回線で溜まっていた分とみなす。 */
const BURST_MS = 4;

type Step = MotionPoint & { at: number };
/** 通る点の列。先頭は今の区間の出発点、最後が目指す位置。 */
type Track = { steps: Step[]; receivedAt: number; interval: number };

function at(track: Track, now: number): MotionPoint {
  const { steps } = track;
  const next = steps.findIndex((step) => step.at > now);
  if (next === -1) return steps[steps.length - 1];
  if (next === 0) return steps[0];
  const from = steps[next - 1];
  const to = steps[next];
  const progress = (now - from.at) / (to.at - from.at);
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
  };
}

/** 送る間隔の見積もり。 */
function intervalAt(track: Track, now: number): number {
  const gap = now - track.receivedAt;
  if (gap > REST_MS) return SEND_INTERVAL_MS;
  return Math.max(
    SEND_INTERVAL_MS,
    track.interval + FOLLOW_INTERVAL * (gap - track.interval),
  );
}

/** 新しく届いた位置に着く時刻。 */
function arrivalTime(last: Step, now: number, interval: number): number {
  // 送る間隔が延びたら、同じ割合だけ遅らせて、次が届く前に止まらないようにする。
  const latest = now + PEER_MOTION_MS * (interval / SEND_INTERVAL_MS);
  const evenly = last.at + interval;
  // 止まっていた後の動き出し。
  if (now - last.at > REST_MS) return latest;
  // 次が遅れて途切れた後。急ぐと先に着いてまた止まり、ゆっくりだと遅れが残るので、送る間隔で着く。
  if (now > evenly) return now + SEND_INTERVAL_MS;
  return Math.min(
    Math.max(now + LONGEST_MS, latest),
    Math.max(
      Math.max(now, last.at) + SHORTEST_LEG_MS,
      evenly + FOLLOW_ARRIVAL * (latest - evenly),
    ),
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * 動く物の一覧（id → 目指す位置）を受け取り、今見せる位置を返す。
 * 目指す位置が変わった次のコマから、着いた次のコマまで、毎コマ 1 回ずつ onFrame を呼ぶ。
 */
export function createPeerMotion(onFrame: () => void) {
  const tracks = new Map<string, Track>();
  let frame: number | null = null;
  // コマの中では同じ時刻で読む。
  let now = 0;

  const resting = (track: Track) =>
    track.steps[track.steps.length - 1].at <= now;
  const tick = (time: number) => {
    frame = null;
    // 着いたコマの次も 1 回だけ呼ぶ（着いた位置を描いてから、使う側が後片付けをする）。
    const moving = [...tracks.values()].some((track) => !resting(track));
    now = Math.max(now, time);
    onFrame();
    if (moving) schedule();
  };
  function schedule() {
    frame ??= requestAnimationFrame(tick);
  }

  return {
    /**
     * 目指す位置を置き換える。一覧に無い物は忘れる。初めての物は starts の位置から動かし、
     * 無ければ目指す位置に置く。
     */
    aim(
      targets: ReadonlyMap<string, MotionPoint>,
      starts?: ReadonlyMap<string, MotionPoint>,
    ) {
      const receivedAt = performance.now();
      const jump = prefersReducedMotion();
      for (const id of tracks.keys()) if (!targets.has(id)) tracks.delete(id);
      for (const [id, { x, y }] of targets) {
        const start = starts?.get(id) ?? { x, y };
        const track = tracks.get(id) ?? {
          steps: [{ x: start.x, y: start.y, at: Number.NEGATIVE_INFINITY }],
          receivedAt: Number.NEGATIVE_INFINITY,
          interval: SEND_INTERVAL_MS,
        };
        const last = track.steps[track.steps.length - 1];
        if (last.x === x && last.y === y) {
          tracks.set(id, track);
          continue;
        }
        if (jump) {
          tracks.set(id, {
            ...track,
            steps: [{ x, y, at: Number.NEGATIVE_INFINITY }],
          });
        } else {
          const interval = intervalAt(track, receivedAt);
          const ahead = track.steps.filter((step) => step.at > receivedAt);
          // 溜まっていた位置が一度に届いたら、途中の跡をたどらず最後の位置へまっすぐ向かう。
          if (receivedAt - track.receivedAt < BURST_MS) ahead.pop();
          tracks.set(id, {
            steps: [
              // コマの途中で届くので、描いた時点でなく届いた時点の位置から続ける。
              { ...at(track, receivedAt), at: receivedAt },
              ...ahead,
              { x, y, at: arrivalTime(last, receivedAt, interval) },
            ],
            receivedAt,
            interval,
          });
        }
        schedule();
      }
    },
    /** 今見せる位置。知らない物は undefined。 */
    position(id: string): MotionPoint | undefined {
      const track = tracks.get(id);
      if (!track) return undefined;
      const { x, y } = at(track, now);
      return { x, y };
    },
    stop() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      tracks.clear();
    },
  };
}
