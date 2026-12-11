"use client";
import { useState } from "react";
import type { CompletedScene } from "@/contracts/completed-rooms";
import { CompletedHistoryView } from "./completed-history-view";
import {
  type CompletedRoomGone,
  useCompletedSceneBoards,
} from "./use-completed-scene-boards";

export type { CompletedRoomGone };

/**
 * 検討の経緯。部屋が通った場面の盤面を読み、帯で切り替えて見返す。
 * 成果の画面の節にも、キャンバスの上に重ねて開く面にも、そのまま置ける。
 */
export function CompletedHistory({
  roomId,
  scenes,
  onUnavailable,
}: {
  roomId: string;
  scenes: readonly CompletedScene[];
  /** 場面を読んだら成果そのものを見られなくなっていたとき。 */
  onUnavailable: (gone: CompletedRoomGone) => void;
}) {
  const [chosen, setChosen] = useState(0);
  const selectedIndex = Math.min(chosen, scenes.length - 1);
  const selected = scenes[selectedIndex].kind;
  const { boards, retry } = useCompletedSceneBoards({
    roomId,
    scenes,
    selected,
    onGone: onUnavailable,
  });
  return (
    <CompletedHistoryView
      scenes={scenes}
      boards={boards}
      selectedIndex={selectedIndex}
      onSelect={setChosen}
      onRetry={() => retry(selected)}
    />
  );
}
