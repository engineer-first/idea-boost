import { describe, expect, it } from "vitest";
import {
  SWIPE_MIN_DISTANCE,
  swipeActionOf,
  swipeDirectionOf,
} from "./vote-swipe";

describe("swipeDirectionOf", () => {
  it("動かした距離が足りないときは、どの向きにも数えない", () => {
    expect(swipeDirectionOf({ dx: SWIPE_MIN_DISTANCE - 1, dy: 0 })).toBeNull();
    expect(swipeDirectionOf({ dx: 10, dy: -20 })).toBeNull();
  });

  it("大きく動いた向き（左右か上下）で数える", () => {
    expect(swipeDirectionOf({ dx: SWIPE_MIN_DISTANCE, dy: 10 })).toBe("right");
    expect(swipeDirectionOf({ dx: -90, dy: 30 })).toBe("left");
    expect(swipeDirectionOf({ dx: 30, dy: -90 })).toBe("up");
    expect(swipeDirectionOf({ dx: -20, dy: 100 })).toBe("down");
  });

  it("斜め 45 度に近いときは、どちらとも決めない", () => {
    expect(swipeDirectionOf({ dx: 100, dy: -95 })).toBeNull();
  });
});

describe("swipeActionOf", () => {
  it("右は「需要ありそう（客観）」、上は「イチオシ！（主観）」、下は「あとで」、左は何もしない", () => {
    expect(swipeActionOf("right")).toBe("objective");
    expect(swipeActionOf("up")).toBe("subjective");
    expect(swipeActionOf("down")).toBe("later");
    expect(swipeActionOf("left")).toBeNull();
    expect(swipeActionOf(null)).toBeNull();
  });
});
