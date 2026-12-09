import { describe, expect, it } from "vitest";
import type { BoardStroke } from "@/contracts/board-stroke";
import { findLatestStrokeBy, findStrokeAt } from "./board-strokes";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function line(id: string, authorId: string, points: number[]): BoardStroke {
  return { id, authorId, kind: "pen", color: "black", width: 4, points };
}

const horizontal = line("a", OTHER, [0, 0, 100, 0]);
const later = line("b", OTHER, [0, 50, 100, 50]);

describe("消しゴムが当たる線", () => {
  it("線の途中の近くを押すと、その線に当たる", () => {
    expect(findStrokeAt([horizontal], { x: 50, y: 5 }, 8)?.id).toBe("a");
  });

  it("離れた所や線の端の先では当たらない", () => {
    expect(findStrokeAt([horizontal], { x: 50, y: 20 }, 8)).toBeNull();
    expect(findStrokeAt([horizontal], { x: 120, y: 0 }, 8)).toBeNull();
  });

  it("蛍光ペンの線は、見えている太い幅のどこを押しても当たる", () => {
    const marker = { ...horizontal, kind: "highlighter" as const };
    expect(findStrokeAt([horizontal], { x: 50, y: 14 }, 8)).toBeNull();
    expect(findStrokeAt([marker], { x: 50, y: 14 }, 8)?.id).toBe("a");
  });

  it("重なっているときは、後から描いた（上にある）線に当たる", () => {
    const crossing = line("c", OTHER, [50, -10, 50, 60]);
    expect(findStrokeAt([horizontal, crossing], { x: 50, y: 0 }, 8)?.id).toBe(
      "c",
    );
  });
});

describe("取り消す線", () => {
  it("自分が最後に描いた線を返し、ほかの人の線は返さない", () => {
    const mine = line("m1", ME, [0, 0, 1, 1]);
    const mine2 = line("m2", ME, [0, 0, 1, 1]);
    expect(findLatestStrokeBy([mine, mine2, later], ME)?.id).toBe("m2");
    expect(findLatestStrokeBy([later], ME)).toBeNull();
  });
});
