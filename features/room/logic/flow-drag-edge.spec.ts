import { describe, expect, it } from "vitest";
import { type FlowDragEdgeInput, flowDragEdgeOf } from "./flow-drag-edge";

const rateOf = (input: FlowDragEdgeInput) => flowDragEdgeOf(input).rate;
const base = {
  frame: { top: 100, bottom: 600 },
  content: { top: 150, bottom: 900 },
  band: { top: 540, bottom: 600 },
  carried: false,
};

describe("持った行が枠の端に来たときに送る向きと速さ", () => {
  it("枠の中ほどでは送らない", () => {
    expect(rateOf({ ...base, y: 400 })).toBe(0);
  });

  it("部品の帯のすぐ上で下へ送り、帯に近いほど速い", () => {
    const far = rateOf({ ...base, y: 505 });
    const near = rateOf({ ...base, y: 535 });
    expect(far).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(far);
  });

  it("枠の一番下の端でも送る。帯の真ん中は外す所なので送らない", () => {
    expect(rateOf({ ...base, y: 596 })).toBe(1);
    expect(rateOf({ ...base, y: 640 })).toBe(1);
    expect(rateOf({ ...base, y: 570 })).toBe(0);
  });

  it("送りながら帯へ入ったら、真ん中でも送り続ける", () => {
    expect(rateOf({ ...base, y: 570, carried: true })).toBe(1);
  });

  it("流れの終わりまで見えていたら、下へは送らない", () => {
    const content = { top: -300, bottom: 530 };
    expect(rateOf({ ...base, content, y: 535 })).toBe(0);
    expect(rateOf({ ...base, content, y: 570, carried: true })).toBe(0);
  });

  it("上に隠れた行があるときだけ、上の端で上へ送る", () => {
    expect(rateOf({ ...base, y: 110 })).toBe(0);
    expect(
      rateOf({ ...base, content: { top: 0, bottom: 700 }, y: 110 }),
    ).toBeLessThan(0);
  });

  it("見せたい範囲の端が見えるまでの残りを返す", () => {
    expect(flowDragEdgeOf({ ...base, y: 535 }).room).toBe(360);
    expect(
      flowDragEdgeOf({ ...base, content: { top: 70, bottom: 900 }, y: 110 })
        .room,
    ).toBe(30);
  });

  it("留まる帯が無ければ、枠の下の端で送る", () => {
    expect(rateOf({ ...base, band: null, y: 590 })).toBeGreaterThan(0);
    expect(rateOf({ ...base, band: null, y: 540 })).toBe(0);
  });
});
