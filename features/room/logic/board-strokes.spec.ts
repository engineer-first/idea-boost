import { describe, expect, it } from "vitest";
import type { BoardStroke } from "@/contracts/board-stroke";
import {
  findLatestStrokeBy,
  findStrokeAt,
  findStrokesAlongSegment,
} from "./board-strokes";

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

describe("消しゴムでなぞった区間に当たる線", () => {
  const vertical = line("v", OTHER, [50, -100, 50, 100]);

  it("前の位置と今の位置の間を速く横切った線にも当たる（点では取りこぼす）", () => {
    // 2 点はどちらも線から遠いが、間の区間が線を横切る。
    expect(findStrokeAt([vertical], { x: 0, y: 0 }, 8)).toBeNull();
    expect(findStrokeAt([vertical], { x: 100, y: 0 }, 8)).toBeNull();
    expect(
      findStrokesAlongSegment(
        [vertical],
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        8,
      ).map((stroke) => stroke.id),
    ).toEqual(["v"]);
  });

  it("区間が交わらなくても、許容幅の内を通れば当たり、外なら当たらない", () => {
    const near = { a: { x: 0, y: 6 }, b: { x: 100, y: 6 } };
    const far = { a: { x: 0, y: 20 }, b: { x: 100, y: 20 } };
    expect(
      findStrokesAlongSegment([horizontal], near.a, near.b, 8),
    ).toHaveLength(1);
    expect(findStrokesAlongSegment([horizontal], far.a, far.b, 8)).toEqual([]);
  });

  it("区間に触れた線をすべて、描いた順で返す", () => {
    const hits = findStrokesAlongSegment(
      [horizontal, later, vertical],
      { x: 50, y: -10 },
      { x: 50, y: 60 },
      4,
    );
    expect(hits.map((stroke) => stroke.id)).toEqual(["a", "b", "v"]);
  });

  it("動かしていない区間（点）でも、その下の線に当たる", () => {
    expect(
      findStrokesAlongSegment(
        [horizontal],
        { x: 50, y: 3 },
        { x: 50, y: 3 },
        4,
      ),
    ).toHaveLength(1);
  });

  it("線の外接の四角から遠い区間は、線の点を調べずに外す", () => {
    let reads = 0;
    const points = new Proxy([0, 0, 100, 0], {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const watched = line("w", OTHER, points as number[]);
    findStrokesAlongSegment([watched], { x: 0, y: 0 }, { x: 1, y: 1 }, 4);
    const first = reads;
    findStrokesAlongSegment(
      [watched],
      { x: 500, y: 500 },
      { x: 600, y: 600 },
      4,
    );
    expect(reads).toBe(first);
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
