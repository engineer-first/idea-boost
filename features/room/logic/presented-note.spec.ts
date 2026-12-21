import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "@/contracts/board";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { getIdeaMapWorldLayout } from "./idea-value-feasibility-map";
import {
  findNewlyPresentedNote,
  ideaMapNoteWorldCenter,
} from "./presented-note";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("findNewlyPresentedNote", () => {
  it("前に無かった共有の付箋のうち、ほかの人が出した最後の 1 枚を返す", () => {
    const known = new Set(["a"]);
    const notes = [
      buildNote({ id: "a", authorId: OTHER, visibility: "shared" }),
      buildNote({ id: "b", authorId: OTHER, visibility: "shared" }),
      buildNote({ id: "c", authorId: OTHER, visibility: "shared" }),
    ];
    expect(findNewlyPresentedNote(known, notes, ME)?.id).toBe("c");
  });

  it("自分の付箋と、自分だけに見える付箋では動かさない", () => {
    const notes = [
      buildNote({ id: "b", authorId: ME, visibility: "shared" }),
      buildNote({ id: "c", authorId: OTHER, visibility: "private" }),
    ];
    expect(findNewlyPresentedNote(new Set(), notes, ME)).toBeNull();
  });
});

describe("ideaMapNoteWorldCenter", () => {
  it("マップ面の上の付箋の中心を、盤面の座標で返す", () => {
    const { plane } = getIdeaMapWorldLayout(0);
    // 実現しやすさ 50・価値 50 は、マップ面の中心。
    expect(ideaMapNoteWorldCenter(buildNote({ x: 50, y: 50 }), plane)).toEqual({
      x: plane.x + plane.width / 2,
      y: plane.y + plane.height / 2,
    });
  });

  it("端の付箋は、マップ面に収めた位置の中心を返す", () => {
    const { plane } = getIdeaMapWorldLayout(0);
    const center = ideaMapNoteWorldCenter(buildNote({ x: 100, y: 0 }), plane);
    expect(center.x).toBe(plane.x + plane.width - NOTE_WIDTH / 2);
  });
});
