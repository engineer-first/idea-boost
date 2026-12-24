import { describe, expect, it } from "vitest";
import { getNoteHeight, NOTE_WIDTH } from "./board";
import { calculateClusters } from "./grouping";
import type { ProtocolNote } from "./room-protocol";
import { buildNote } from "./room-protocol.fixture";

const NEAR = 60;

/** 全部の組を比べる、分かりやすい計算。まとまりの中の並びも含めて、これと同じになる。 */
function clustersByAllPairs(notes: ProtocolNote[]): string[][] {
  const near = (a: ProtocolNote, b: ProtocolNote) =>
    Math.abs(a.x - b.x) - NOTE_WIDTH <= NEAR &&
    Math.max(a.y, b.y) -
      Math.min(
        a.y + getNoteHeight(a.content, a.fontSize),
        b.y + getNoteHeight(b.content, b.fontSize),
      ) <=
      NEAR;
  const seen = new Set<string>();
  const clusters: string[][] = [];
  for (const start of notes) {
    if (seen.has(start.id)) continue;
    seen.add(start.id);
    const stack = [start];
    const cluster: string[] = [];
    for (let note = stack.pop(); note; note = stack.pop()) {
      cluster.push(note.id);
      for (const other of notes)
        if (!seen.has(other.id) && near(note, other)) {
          seen.add(other.id);
          stack.push(other);
        }
    }
    clusters.push(cluster);
  }
  return clusters;
}

/** 毎回同じ並びになる擬似乱数。 */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe("近い付箋のまとまり", () => {
  it.each([1, 2, 3, 4, 5, 6])(
    "散らばり方 %i で、全部の組を比べた結果と、中の並びまで同じになる",
    (seed) => {
      const next = random(seed);
      const spread = 700 + seed * 900;
      const notes = Array.from({ length: 120 }, (_, index) =>
        buildNote({
          id: `eeeeeeee-eeee-4eee-8eee-${String(index).padStart(12, "0")}`,
          content: "あ".repeat(Math.floor(next() * 120)),
          // 同じ横位置の付箋と、整数でない位置も混ぜる。
          x: index % 5 === 0 ? 200 : next() * spread - 300,
          y: next() * spread - 300,
        }),
      );
      expect(calculateClusters(notes)).toEqual(clustersByAllPairs(notes));
    },
  );

  it("ちょうど届く距離は同じまとまり、1 つ外れると別になる", () => {
    const pair = (gap: number) =>
      calculateClusters([
        buildNote({ id: "a", x: 0, y: 0 }),
        buildNote({ id: "b", x: NOTE_WIDTH + gap, y: 0 }),
      ]).length;
    expect(pair(NEAR)).toBe(1);
    expect(pair(NEAR + 1)).toBe(2);
  });
});
