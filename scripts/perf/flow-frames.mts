// 録った画面のコマ（粗い明るさの格子）の前後の差分から、ちらつきの候補を拾う（perf:flow）。
// 見るのは 3 つ：中身がいったん消える（白い画面のはさまり）、同じ場所が間を空けて何度も
// 入れ替わる（骨組み → 中身 → 別の中身）、使えるようになった後も画面が変わり続ける。

export type Frame = { atMs: number; grid: number[] };
export type FrameReport = {
  frames: number;
  /** 押してから、画面が最初に変わるまで（押した手応えの遅れ）。 */
  firstChangeMs?: number;
  /** 押してから、画面が最後に変わるまで。 */
  settledMs?: number;
  /** 中身のある画面の間に、中身がほぼ消えた画面がはさまった時間の合計。 */
  blankMs: number;
  /** 間を空けて 2 回以上（3 回以上）変わった場所の、画面に占める割合。 */
  changedTwiceShare: number;
  changedThriceShare: number;
  /** 使えるようになった後に変わった場所の割合。 */
  lateChangeShare: number;
  notes: string[];
  /** 目で確かめるために残すコマ（番号と理由）。 */
  evidence: { frame: number; why: string }[];
};

// 1 マスの明るさがこれより動いたら「変わった」とみなす（JPEG の揺れより大きい値）。
const CELL_CHANGE = 14;
// 画面のこの割合より小さい変化（カーソルの点滅など）は、時刻の判定に使わない。
const MIN_SHARE = 0.003;
// 変化の間がこれより空いたら、別の入れ替わりとして数える。短いと 1 つの動きを 2 回に数えてしまう。
const BURST_GAP_MS = 250;
// 入れ替わり・遅れた変化として知らせる面積の下限。
const NOTE_SHARE = 0.02;

// いちばん多い明るさ（背景）から外れたマスの割合。中身の多さの目安。
function contentShare(grid: number[]): number {
  const buckets = new Map<number, number>();
  for (const value of grid) {
    const key = value >> 3;
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  let background = 0;
  let most = 0;
  for (const [key, count] of buckets)
    if (count > most) {
      most = count;
      background = key * 8 + 4;
    }
  let content = 0;
  for (const value of grid) if (Math.abs(value - background) > 10) content++;
  return content / grid.length;
}

// 場面のコマを選ぶ。録画は画面が変わったときしかコマを出さないので、起点より前は
// 「変わる前の画面」として最後の 1 枚だけ残す。
export function sceneFrames<T extends { at: number }>(
  shots: T[],
  start: number,
  end: number,
): T[] {
  const before = shots.findLast((shot) => shot.at < start);
  return [
    ...(before ? [before] : []),
    ...shots.filter((shot) => shot.at >= start && shot.at <= end),
  ];
}

// 失敗の文面や出力に、ルームの ID と入室の控えを残さない。
export function redactUrls(text: string): string {
  return text
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      ":id",
    )
    .replace(/([?&]entry=)[^&\s"'#]+/g, "$1…");
}

export function analyzeFrames(
  frames: Frame[],
  size: { cols: number; rows: number },
  readyMs: number,
): FrameReport {
  const cells = size.cols * size.rows;
  const notes: string[] = [];
  const evidence: FrameReport["evidence"] = [];
  let firstChangeMs: number | undefined;
  let settledMs: number | undefined;
  // マスごとの、間を空けた変化の回数と、最後に変わった時刻。
  const bursts = new Array<number>(cells).fill(0);
  const lastChange = new Array<number>(cells).fill(Number.NEGATIVE_INFINITY);
  const late = new Array<boolean>(cells).fill(false);
  // コマごとの、2 回目以降の入れ替わりが始まったマスの数。
  const repeatStarts = new Array<number>(frames.length).fill(0);

  for (let i = 1; i < frames.length; i++) {
    const { atMs, grid } = frames[i];
    const before = frames[i - 1].grid;
    let changed = 0;
    for (let cell = 0; cell < cells; cell++) {
      if (Math.abs(grid[cell] - before[cell]) <= CELL_CHANGE) continue;
      changed++;
      if (atMs < 0) continue;
      if (atMs - lastChange[cell] > BURST_GAP_MS) {
        bursts[cell]++;
        if (bursts[cell] >= 2) repeatStarts[i]++;
      }
      lastChange[cell] = atMs;
      if (atMs > readyMs + 100) late[cell] = true;
    }
    if (atMs >= 0 && changed / cells >= MIN_SHARE) {
      firstChangeMs ??= Math.round(atMs);
      settledMs = Math.round(atMs);
    }
  }

  // 中身がいったん消える：前後より中身が大きく減ったコマの並びを、はさまりとして数える。
  const content = frames.map((frame) => contentShare(frame.grid));
  let blankMs = 0;
  for (let i = 1; i < frames.length - 1; i++) {
    const before = content[i - 1];
    if (before < 0.02 || content[i] >= before * 0.35) continue;
    let end = i;
    while (end < frames.length && content[end] < before * 0.35) end++;
    if (end === frames.length) break;
    if (content[end] < 0.02) continue;
    const duration = Math.round(frames[end].atMs - frames[i].atMs);
    blankMs += duration;
    notes.push(
      `白い画面のはさまり ${duration}ms（${Math.round(frames[i].atMs)}ms から。中身がいったん消えて、また出た）`,
    );
    evidence.push(
      { frame: i - 1, why: "消える前" },
      { frame: i, why: "中身が消えた" },
      { frame: end, why: "また出た" },
    );
    i = end;
  }

  const share = (test: (cell: number) => boolean) => {
    let count = 0;
    for (let cell = 0; cell < cells; cell++) if (test(cell)) count++;
    return count / cells;
  };
  const changedTwiceShare = share((cell) => bursts[cell] >= 2);
  const changedThriceShare = share((cell) => bursts[cell] >= 3);
  const lateChangeShare = share((cell) => late[cell]);
  if (changedTwiceShare >= NOTE_SHARE) {
    const moments = repeatStarts
      .map((count, frame) => ({ count, frame }))
      .filter((moment) => moment.count / cells >= MIN_SHARE)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .sort((a, b) => a.frame - b.frame);
    notes.push(
      `同じ場所が間を空けて 2 回以上入れ替わった：画面の ${Math.round(changedTwiceShare * 100)}%（3 回以上は ${Math.round(changedThriceShare * 100)}%。${moments.map((moment) => `${Math.round(frames[moment.frame].atMs)}ms`).join("・")} ごろ）`,
    );
    for (const moment of moments)
      evidence.push(
        { frame: moment.frame - 1, why: "入れ替わる前" },
        { frame: moment.frame, why: "入れ替わった後" },
      );
  }
  if (lateChangeShare >= NOTE_SHARE && settledMs !== undefined)
    notes.push(
      `使えるようになった後も画面の ${Math.round(lateChangeShare * 100)}% が変わった（${settledMs}ms まで）`,
    );

  return {
    frames: frames.length,
    firstChangeMs,
    settledMs,
    blankMs,
    changedTwiceShare,
    changedThriceShare,
    lateChangeShare,
    notes,
    evidence,
  };
}
