import type {
  CompletedBoard,
  CompletedScene,
} from "@/contracts/completed-rooms";
import {
  completedBoardFixture,
  completedRoomFixture,
  completedSceneBoardFixture,
} from "@/contracts/completed-rooms.fixture";
import type { SceneBoards } from "./use-completed-scene-boards";

/** すべての場面を読み終えた帯と盤面。stories とテスト専用。 */
export function completedSceneBoardsFixture(
  scenes: readonly CompletedScene[] = completedRoomFixture().scenes,
): SceneBoards {
  return Object.fromEntries(
    scenes.map((scene) => [
      scene.kind,
      {
        status: "loaded",
        response: { scene, board: completedSceneBoardFixture(scene.kind) },
      },
    ]),
  );
}

/**
 * 2 軸マップの場面。points は付箋の位置（横・縦とも 0〜100 の割合、縦は上ほど大きい）。
 * 数だけ渡すと、決まった順でばらまく。stories とテスト専用。
 */
export function completedMapBoardFixture(
  points: number | readonly (readonly [number, number])[],
  content: (index: number) => string = (index) => `案${index}`,
): CompletedBoard {
  const placed =
    typeof points === "number"
      ? Array.from(
          { length: points },
          (_, i) => [(i * 37) % 101, (i * 61 + 13) % 101] as const,
        )
      : points;
  return completedBoardFixture({
    kind: "idea-mapping",
    phase: 3,
    layout: "map",
    groups: [],
    ideaMapSizeLevel: 4,
    notes: placed.map(([x, y], index) => ({
      id: `n${index}`,
      content: content(index),
      x,
      y,
      color: index % 3 === 0 ? "blue" : "yellow",
      fontSize: 16,
      stackOrder: index,
      excluded: false,
    })),
  });
}
