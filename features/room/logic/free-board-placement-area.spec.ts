import { describe, expect, it } from "vitest";
import { CANVAS_COORDINATE_LIMIT } from "@/contracts/board";
import {
  FREE_BOARD_PLACEMENT_AREA_MAX_SIZE,
  FreeBoardPlacementAreaSchema,
} from "@/contracts/room-protocol";
import { freeBoardPlacementArea } from "./free-board-placement-area";

describe("フリーボードで書いた人の見えている所", () => {
  it("書く欄・道具・見出しを除いた所を、板の座標で返す", () => {
    expect(
      freeBoardPlacementArea({
        size: { width: 1440, height: 900 },
        insets: { top: 80, right: 0, bottom: 120, left: 80 },
        camera: { x: 100, y: -200, zoom: 2 },
      }),
    ).toEqual({ x: -10, y: 140, width: 680, height: 350 });
  });

  it("画面がまだ測れないときは返さない（アプリの決まった並びに任せる）", () => {
    expect(
      freeBoardPlacementArea({
        size: { width: 0, height: 0 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
        camera: { x: 0, y: 0, zoom: 1 },
      }),
    ).toBeNull();
    expect(
      freeBoardPlacementArea({
        size: { width: 400, height: 300 },
        insets: { top: 200, right: 0, bottom: 200, left: 0 },
        camera: { x: 0, y: 0, zoom: 1 },
      }),
    ).toBeNull();
  });

  it("とても引いた画面では、見えている所の中央を上限の大きさに切る", () => {
    const area = freeBoardPlacementArea({
      size: { width: 1000, height: 1000 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: { x: 500, y: 500, zoom: 0.01 },
    });
    expect(area).toEqual({
      x: -FREE_BOARD_PLACEMENT_AREA_MAX_SIZE / 2,
      y: -FREE_BOARD_PLACEMENT_AREA_MAX_SIZE / 2,
      width: FREE_BOARD_PLACEMENT_AREA_MAX_SIZE,
      height: FREE_BOARD_PLACEMENT_AREA_MAX_SIZE,
    });
  });

  it("板の端の近くでは、板の座標の範囲に収まるよう切る", () => {
    const area = freeBoardPlacementArea({
      size: { width: 1000, height: 800 },
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      camera: { x: -999_600, y: 999_700, zoom: 1 },
    });
    expect(area).not.toBeNull();
    if (!area) return;
    expect(area.x + area.width).toBeLessThanOrEqual(CANVAS_COORDINATE_LIMIT);
    expect(area.y).toBeGreaterThanOrEqual(-CANVAS_COORDINATE_LIMIT);
    expect(area.y + area.height).toBeLessThanOrEqual(CANVAS_COORDINATE_LIMIT);
    expect(FreeBoardPlacementAreaSchema.safeParse(area).success).toBe(true);
  });
});
