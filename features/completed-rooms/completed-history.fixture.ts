import type { CompletedScene } from "@/contracts/completed-rooms";
import {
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
