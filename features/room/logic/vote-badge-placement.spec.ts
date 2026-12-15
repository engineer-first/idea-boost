import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "@/contracts/board";
import {
  VOTE_BADGE_HEIGHT,
  VOTE_BADGE_STAMP_SHIFT,
  voteBadgeRect,
  voteBadgeWidth,
} from "@/features/dot-vote";
import { voteBadgePlacementsOnBoard } from "./vote-badge-placement";

type TestNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
  votes: number;
  z: number;
  stamp?: "bottom-right" | "top-right" | "top-left";
  /** 決定した付箋を広げる起点（横・縦とも同じ）。渡さなければ中心。 */
  origin?: 0 | 0.5 | 1;
};

const make = (
  id: string,
  x: number,
  y: number,
  options: Partial<TestNote> = {},
): TestNote => ({
  id,
  x,
  y,
  content: "見本",
  fontSize: 16,
  votes: 1,
  z: 1,
  ...options,
});

const placements = (notes: TestNote[]) =>
  voteBadgePlacementsOnBoard(notes, {
    noteStyle: "sticky",
    countsOf: (note) =>
      note.votes === 0 ? null : { subjective: note.votes, objective: 0 },
    zIndexOf: (note) => note.z,
    decisionPlacementOf: (note) =>
      note.stamp && { originX: 0.5, originY: 0.5, stampCorner: note.stamp },
  });

describe("voteBadgePlacementsOnBoard", () => {
  it("票の無い付箋には札の置き場所を返さない", () => {
    expect(placements([make("a", 0, 0, { votes: 0 })]).has("a")).toBe(false);
  });

  it("離れた付箋の札は、どれも右下にずらさず貼る", () => {
    const result = placements([make("a", 0, 0), make("b", 400, 300)]);
    expect(result.get("a")).toEqual({
      placement: { shift: 0, drop: 0, raised: false },
    });
    expect(result.get("b")).toEqual({
      placement: { shift: 0, drop: 0, raised: false },
    });
  });

  it("決定のはんこが右下の付箋は、右下のまま、はんこの左へずらして貼る", () => {
    expect(
      placements([make("a", 0, 0, { stamp: "bottom-right" })]).get("a"),
    ).toEqual({
      placement: { shift: VOTE_BADGE_STAMP_SHIFT, drop: 0, raised: false },
    });
  });

  it("上下左右を付箋に囲まれて詰まっていても、札は右下のままにし、縁取って前に描く", () => {
    const covered = make("a", 0, 0, { z: 1 });
    const above = make("b", -20, -100, { votes: 0, z: 4 });
    const below = make("c", -20, 100, { votes: 0, z: 6 });
    expect(placements([covered, above, below]).get("a")).toEqual({
      placement: { shift: 0, drop: 0, raised: true },
    });
  });

  it("縦に詰めて並べた付箋の札は、どれも右下にそろい、下の付箋に掛かる札だけ縁取る", () => {
    // 付箋の高さより狭い間隔で縦に 3 枚。下に付箋のある 2 枚は、札が下の付箋の上の端に掛かる。
    const notes = [
      make("top", 0, 0),
      make("middle", 0, 160),
      make("bottom", 0, 320),
    ];
    const result = placements(notes);
    expect(
      [...result.values()].map(({ placement }) => placement.shift),
    ).toEqual([0, 0, 0]);
    expect(result.get("top")?.placement.raised).toBe(true);
    expect(result.get("middle")?.placement.raised).toBe(true);
    expect(result.get("bottom")?.placement.raised).toBe(false);
  });

  it("ほかの付箋の札は、決定した付箋のはんこに重ねず、左へずらす", () => {
    // n の右下の札が、右隣で決定した付箋 d の左上のはんこに掛かる。
    const decided = make("d", 230, 150, { votes: 0, z: 9, stamp: "top-left" });
    const n = make("n", 0, 0, { z: 1 });
    const placement = placements([decided, n]).get("n")?.placement;
    expect(placement?.shift).toBeGreaterThan(0);
  });

  it("同じ並びは、盤面のどこ（負の座標や半端な座標）に置いても、札を同じ整数の幅だけずらす", () => {
    const shiftAt = (dx: number) => {
      const decided = make("d", 230 + dx, 150, {
        votes: 0,
        z: 9,
        stamp: "top-left",
      });
      const n = make("n", dx, 0, { z: 1 });
      return placements([decided, n]).get("n")?.placement.shift;
    };
    const expected = shiftAt(0);
    expect(expected).toBeGreaterThan(0);
    expect(Number.isInteger(expected)).toBe(true);
    for (let dx = -900; dx <= 100; dx += 7) {
      expect([dx, shiftAt(dx)]).toEqual([dx, expected]);
      expect([dx + 0.3, shiftAt(dx + 0.3)]).toEqual([dx + 0.3, expected]);
    }
  });
});

describe("札どうしが重ならない", () => {
  const NOTE_HEIGHT = 150;
  type Rect = { x: number; y: number; width: number; height: number };
  type VotedNote = TestNote & {
    counts: { subjective: number; objective: number };
  };
  const voted = (
    id: string,
    x: number,
    y: number,
    counts: VotedNote["counts"],
    options: Partial<TestNote> = {},
  ): VotedNote => ({ ...make(id, x, y, options), counts });

  // 札を実際に描く範囲。決定した付箋は、札ごと起点から 1.1 倍に広げて描く（sticky-note.css）。
  const drawnBadges = (notes: VotedNote[]): Record<string, Rect> => {
    const result = voteBadgePlacementsOnBoard(notes, {
      noteStyle: "sticky",
      sizeOf: () => ({ width: NOTE_WIDTH, height: NOTE_HEIGHT }),
      countsOf: (note) => note.counts,
      zIndexOf: (note) => note.z,
      decisionPlacementOf: (note) =>
        note.stamp && {
          originX: note.origin ?? 0.5,
          originY: note.origin ?? 0.5,
          stampCorner: note.stamp,
        },
    });
    return Object.fromEntries(
      notes.map((note) => {
        const placement = result.get(note.id)?.placement;
        if (!placement) throw new Error("札がありません");
        const rect = voteBadgeRect(
          { x: note.x, y: note.y, width: NOTE_WIDTH, height: NOTE_HEIGHT },
          { width: voteBadgeWidth(note.counts), height: VOTE_BADGE_HEIGHT },
          placement,
        );
        if (!note.stamp) return [note.id, rect];
        const cx = note.x + NOTE_WIDTH * (note.origin ?? 0.5);
        const cy = note.y + NOTE_HEIGHT * (note.origin ?? 0.5);
        return [
          note.id,
          {
            x: cx + (rect.x - cx) * 1.1,
            y: cy + (rect.y - cy) * 1.1,
            width: rect.width * 1.1,
            height: rect.height * 1.1,
          },
        ];
      }),
    );
  };
  const overlapArea = (a: Rect, b: Rect) =>
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const both = { subjective: 3, objective: 3 };

  it("半分重なった付箋は、右の付箋の札を右下に残し、左の付箋の札だけを左へずらす", () => {
    const badges = drawnBadges([
      voted("front", 0, 0, both, { z: 2 }),
      voted("back", 60, 10, both, { z: 1 }),
    ]);
    expect(overlapArea(badges.front, badges.back)).toBe(0);
    expect(badges.back.x + badges.back.width).toBe(60 + NOTE_WIDTH + 8);
    expect(badges.front.y).toBe(142);
  });

  it("2 種類の票の付いた付箋を、どれだけずらして重ねても、札どうしは重ならない", () => {
    for (let dx = -220; dx <= 220; dx += 10) {
      for (let dy = -40; dy <= 40; dy += 10) {
        const badges = drawnBadges([
          voted("front", 0, 0, both, { z: 2 }),
          voted("back", dx, dy, both, { z: 1 }),
        ]);
        expect([dx, dy, overlapArea(badges.front, badges.back)]).toEqual([
          dx,
          dy,
          0,
        ]);
      }
    }
  });

  it("同じ所に 4 枚重ねても、どの札も重ならず、付箋の左へはみ出さない", () => {
    const badges = Object.values(
      drawnBadges(
        ["a", "b", "c", "d"].map((id, z) => voted(id, 0, 0, both, { z })),
      ),
    );
    for (const [index, badge] of badges.entries()) {
      expect(badge.x).toBeGreaterThanOrEqual(-8);
      for (const other of badges.slice(index + 1))
        expect(overlapArea(badge, other)).toBe(0);
    }
  });

  it.each(
    (["top-right", "top-left", "bottom-right"] as const).flatMap((stamp) =>
      ([0, 0.5, 1] as const).map((origin) => [stamp, origin] as const),
    ),
  )(
    "決定して広げた付箋（はんこが %s、広げる起点が %s）の札とも重ならない",
    (stamp, origin) => {
      for (let dx = -220; dx <= 220; dx += 10) {
        for (const dy of [-20, -8, 0, 8, 20]) {
          const badges = drawnBadges([
            voted("decided", 0, 0, both, { z: 9, stamp, origin }),
            voted("other", dx, dy, { subjective: 1, objective: 0 }),
          ]);
          expect([dx, dy, overlapArea(badges.decided, badges.other)]).toEqual([
            dx,
            dy,
            0,
          ]);
        }
      }
    },
  );
});
