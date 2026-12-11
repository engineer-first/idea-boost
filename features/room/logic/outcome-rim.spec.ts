import { describe, expect, it } from "vitest";
import { BOARD_AREA_PADDING } from "./board-minimap";
import {
  NEXT_PATH_GAP,
  NEXT_PATH_HEIGHT,
  NEXT_PATH_OFFSET,
  NEXT_PATH_WIDTH,
  nextPathTags,
  outcomeRimBounds,
  outcomeToolsCard,
} from "./outcome-rim";

describe("outcomeRimBounds", () => {
  it("成果の物の広がりを、地図の区画と同じだけ広げた範囲にする", () => {
    expect(
      outcomeRimBounds([
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 200, y: 300, width: 100, height: 50 },
      ]),
    ).toEqual({
      x: -BOARD_AREA_PADDING,
      y: -BOARD_AREA_PADDING,
      width: 300 + BOARD_AREA_PADDING * 2,
      height: 350 + BOARD_AREA_PADDING * 2,
    });
  });

  it("成果の物が無ければ台紙を敷かない", () => {
    expect(outcomeRimBounds([])).toBeNull();
  });
});

describe("nextPathTags", () => {
  const rim = { x: 0, y: 0, width: 800, height: 500 };

  it("台紙の右に、持って帰る・モックアップ・PRD の順で縦に並べる", () => {
    const tags = nextPathTags(rim, { mockup: false, prd: false });
    expect(tags.map((tag) => tag.key)).toEqual(["take", "mockup", "prd"]);
    expect(tags[0]?.bounds).toEqual({
      x: 800 + NEXT_PATH_OFFSET,
      y: 0,
      width: NEXT_PATH_WIDTH,
      height: NEXT_PATH_HEIGHT,
    });
    expect(tags[2]?.bounds.y).toBe((NEXT_PATH_HEIGHT + NEXT_PATH_GAP) * 2);
  });

  it("使い始めた道の札は出さず、残りを詰める", () => {
    const tags = nextPathTags(rim, { mockup: true, prd: false });
    expect(tags.map((tag) => tag.key)).toEqual(["take", "prd"]);
    expect(tags[1]?.bounds.y).toBe(NEXT_PATH_HEIGHT + NEXT_PATH_GAP);
    expect(
      nextPathTags(rim, { mockup: true, prd: true }).map((tag) => tag.key),
    ).toEqual(["take"]);
  });
});

describe("outcomeToolsCard", () => {
  it("成果の物の下、左端にそろえて置き、台紙はその札まで伸びる", () => {
    const items = [
      { x: 0, y: 0, width: 200, height: 300 },
      { x: 240, y: 40, width: 200, height: 400 },
    ];
    const card = outcomeToolsCard(items);
    expect(card).toEqual({
      x: 0,
      y: 440 + NEXT_PATH_GAP * 2,
      width: NEXT_PATH_WIDTH,
      height: NEXT_PATH_HEIGHT,
    });
    const rim = outcomeRimBounds([...items, ...(card ? [card] : [])]);
    expect(rim && rim.y + rim.height).toBeGreaterThan(
      (card?.y ?? 0) + NEXT_PATH_HEIGHT,
    );
  });

  it("成果の物が無ければ置かない", () => {
    expect(outcomeToolsCard([])).toBeNull();
  });
});
