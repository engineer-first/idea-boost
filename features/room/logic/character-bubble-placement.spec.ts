import { describe, expect, it } from "vitest";
import { placeBubbleBesideStepBar } from "./character-bubble-placement";

const box = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});
const character = box(384, 12, 464, 74);
const stepBar = box(538, 12, 902, 136);
const bubble = { width: 324, height: 41 };

describe("placeBubbleBesideStepBar", () => {
  it("ひらめのすぐ下で、帯の左に収める", () => {
    const placed = placeBubbleBesideStepBar({
      character,
      stepBar,
      bubble,
      leftSurfaces: [box(12, 12, 372, 56)],
    });
    expect(placed).toEqual({ left: -178, top: 66, maxWidth: 325 });
  });

  it("開いた決定事項の札が横にあるときは、札と帯の間の幅で折り返す", () => {
    const placed = placeBubbleBesideStepBar({
      character,
      stepBar,
      bubble,
      leftSurfaces: [box(12, 12, 212, 266)],
    });
    expect(placed).toEqual({ left: -164, top: 66, maxWidth: 310 });
  });

  it("短い一言は、ひらめの左端にそろえる", () => {
    const placed = placeBubbleBesideStepBar({
      character,
      stepBar,
      bubble: { width: 120, height: 41 },
      leftSurfaces: [],
    });
    expect(placed?.left).toBe(0);
  });

  it("すき間が狭いときと、帯が下の段にあるときは置き直さない", () => {
    expect(
      placeBubbleBesideStepBar({
        character,
        stepBar,
        bubble,
        leftSurfaces: [box(12, 12, 372, 266)],
      }),
    ).toBeNull();
    expect(
      placeBubbleBesideStepBar({
        character,
        stepBar: box(538, 80, 902, 170),
        bubble,
        leftSurfaces: [],
      }),
    ).toBeNull();
  });
});
