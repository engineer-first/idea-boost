"use client";
import { createContext, useContext } from "react";
import type { CompletedScene } from "@/contracts/completed-rooms";

/**
 * 続きのキャンバスから、元の成果の検討の経緯（場面）を全面に重ねて開く頼み。
 * 経緯の部品は成果の機能にあるので、盤面は開く・閉じると何を開くかだけを渡し、描くのはページが渡した部品に任せる。
 */
export type OutcomeHistoryRequest = {
  roomId: string;
  scenes: readonly CompletedScene[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const OutcomeHistoryRequestContext =
  createContext<OutcomeHistoryRequest | null>(null);

export const OutcomeHistoryRequestProvider =
  OutcomeHistoryRequestContext.Provider;

/** 盤面から頼まれた検討の経緯。盤面の外で使うと null。 */
export function useOutcomeHistoryRequest(): OutcomeHistoryRequest | null {
  return useContext(OutcomeHistoryRequestContext);
}
