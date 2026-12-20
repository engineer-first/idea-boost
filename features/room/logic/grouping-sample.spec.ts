import { describe, expect, it } from "vitest";
import {
  GROUPING_SAMPLE_END_MS,
  GROUPING_SAMPLE_LOOP_MS,
  groupingSampleAt,
} from "./grouping-sample";

const TEXTS = [
  "会議がいつも長引く",
  "決めたことが伝わっていない",
  "新しい人が質問しづらい",
  "雑談する時間がない",
];
const groupsAt = (ms: number) =>
  groupingSampleAt(ms, TEXTS).groups.map(
    (group) => group.id.replace("temp-", "").split(",").length,
  );

describe("groupingSampleAt", () => {
  it("離れている間は枠が無く、寄せるたびに盤面と同じ計算で 2 枚の枠が増える", () => {
    expect(groupsAt(0)).toEqual([]);
    expect(groupsAt(GROUPING_SAMPLE_END_MS / 2)).toEqual([2]);
    expect(groupsAt(GROUPING_SAMPLE_END_MS)).toEqual([2, 2]);
  });

  it("動かしている付箋は 1 枚だけで、カーソルはその付箋の上にある", () => {
    for (let ms = 0; ms <= GROUPING_SAMPLE_LOOP_MS; ms += 50) {
      const { notes, draggingId, cursor } = groupingSampleAt(ms, TEXTS);
      const dragging = notes.find((note) => note.id === draggingId);
      if (!dragging) continue;
      expect(cursor.x).toBeGreaterThan(dragging.x);
      expect(cursor.x).toBeLessThan(dragging.x + 200);
      expect(cursor.y).toBeGreaterThan(dragging.y);
      expect(cursor.y).toBeLessThan(dragging.y + 150);
    }
  });

  it("繰り返しの終わりでは、最初の並びに戻っている", () => {
    expect(groupingSampleAt(GROUPING_SAMPLE_LOOP_MS, TEXTS)).toEqual(
      groupingSampleAt(0, TEXTS),
    );
  });
});
