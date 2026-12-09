import { describe, expect, it } from "vitest";
import { strokePath } from "./stroke-path";

type Segment = { from: number[]; control: number[]; to: number[] };

// 描く道筋を、始点・曲げる点・終点の組に読む。直線は曲げる点を終点と同じにする。
function segmentsOf(d: string): Segment[] {
  const tokens = d.match(/[MLQ]|-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? [];
  const segments: Segment[] = [];
  let at: number[] = [];
  for (let i = 0; i < tokens.length; ) {
    const command = tokens[i++];
    const read = () => [Number(tokens[i++]), Number(tokens[i++])];
    if (command === "M") at = read();
    else if (command === "L") {
      const to = read();
      segments.push({ from: at, control: to, to });
      at = to;
    } else if (command === "Q") {
      const control = read();
      const to = read();
      segments.push({ from: at, control, to });
      at = to;
    }
  }
  return segments;
}

// 速く描いた丸：pointermove が 60 回/秒のとき、1 周 0.25 秒で届く 16 点。
function fastCircle(): number[] {
  return Array.from({ length: 17 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2;
    return [100 + Math.cos(angle) * 70, 100 + Math.sin(angle) * 70];
  }).flat();
}

function angleBetween(a: number[], b: number[]): number {
  const cross = a[0] * b[1] - a[1] * b[0];
  const dot = a[0] * b[0] + a[1] * b[1];
  return Math.abs(Math.atan2(cross, dot));
}

describe("ペンの線の道筋", () => {
  it("速く描いた丸でも、点と点のつなぎ目で向きが急に変わらない（角が出ない）", () => {
    const segments = segmentsOf(strokePath(fastCircle()));
    let corners = 0;
    for (let i = 1; i < segments.length; i++) {
      const before = segments[i - 1];
      const after = segments[i];
      // 直線は曲げる点が終点と重なるので、向きは始点から終点で見る。
      const incomingFrom =
        before.control === before.to ? before.from : before.control;
      const outgoingTo = after.control === after.to ? after.to : after.control;
      const incoming = [
        before.to[0] - incomingFrom[0],
        before.to[1] - incomingFrom[1],
      ];
      const outgoing = [
        outgoingTo[0] - after.from[0],
        outgoingTo[1] - after.from[1],
      ];
      if (angleBetween(incoming, outgoing) > 0.01) corners++;
    }
    expect(corners).toBe(0);
  });

  it("描き始めた所から、今ペンがある所（最後の点）まで届く", () => {
    const points = fastCircle();
    const segments = segmentsOf(strokePath(points));
    expect(segments[0].from).toEqual([points[0], points[1]]);
    expect(segments.at(-1)?.to).toEqual(points.slice(-2));
  });

  it("2 点だけの線はまっすぐつなぐ", () => {
    expect(strokePath([0, 0, 10, 5])).toBe("M0 0L10 5");
  });
});
