"use client";

import { useTranslations } from "next-intl";
import type { RoomPhase } from "@/contracts/phase";
import { useFullStepName } from "./board-location";

// 盤面の大見出し。見える現在地はステップバーや現在地の札が示すので、読み上げの見出し移動にだけ渡す。
export function BoardHeading({ phase }: { phase: RoomPhase }) {
  const t = useTranslations("app.boardLocation");
  const flow = useTranslations("app.lobbyFlow");
  const stepName = useFullStepName(phase);
  const name =
    phase.kind === "free"
      ? flow("boardMode.free")
      : phase.kind === "step"
        ? // 並びが届く前はステップの名前が違うことがあるので、フェーズの名前にする。
          (stepName ?? t(`phaseTitles.${phase.phase}`))
        : t("waiting");
  return <h1 className="sr-only">{name}</h1>;
}
