"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { listFlowSteps } from "@/contracts/room-flow";
import {
  getRoomRecipe,
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
} from "@/contracts/room-recipes";
import { boardSampleSceneAt } from "../logic/board-sample-scene";
import { getLobbyFlowOverview } from "../logic/lobby-flow";
import {
  ROOM_START_DEFAULT,
  useRoomStartChoice,
} from "../logic/room-start-choice";
import { usePrefersReducedMotion } from "../logic/use-prefers-reduced-motion";
import { BoardSampleStage } from "./board-sample-stage";
import styles from "./room-start-sample.module.css";

// ホームの作成の欄の右で、選んだプリセットのルームの盤面を見せる。流れのあるプリセットは
// ステップの順に静かに送り（予告の帯や操作は出さない）、動きを減らす設定では送らずに
// 最初のフェーズの決定の盤面で止める。フリーボードとマインドマップはそれぞれの形を見せる。
// 付箋に人の名前は入れない。
export const ROOM_START_SAMPLE_SCENE_MS = 2400;

export function RoomStartSample() {
  const t = useTranslations("app.createRoom.recipes.sample");
  const locale = useLocale();
  const { choice } = useRoomStartChoice();
  const reducedMotion = usePrefersReducedMotion();
  const ideasOnly = choice === ROOM_START_IDEAS_ONLY;
  const flow =
    choice !== ROOM_START_FREE_BOARD && choice !== ROOM_START_MIND_MAP;
  const recipe = flow
    ? getRoomRecipe(ideasOnly ? ROOM_START_DEFAULT : choice)
    : null;
  const startPhase = ideasOnly ? 3 : 1;
  const steps = recipe ? listFlowSteps(recipe.skippedSteps, startPhase) : [];
  const stepKeys = steps.map((step) => step.key).join(" ");

  // 送っている位置。プリセットを変えたら最初から。
  const [position, setPosition] = useState({ stepKeys, index: 0 });
  const index = position.stepKeys === stepKeys ? position.index : 0;
  useEffect(() => {
    if (reducedMotion || !stepKeys) return;
    const count = stepKeys.split(" ").length;
    const timer = setInterval(
      () =>
        setPosition((current) => ({
          stepKeys,
          index:
            ((current.stepKeys === stepKeys ? current.index : 0) + 1) % count,
        })),
      ROOM_START_SAMPLE_SCENE_MS,
    );
    return () => clearInterval(timer);
  }, [reducedMotion, stepKeys]);

  if (!recipe)
    return (
      <BoardSampleStage
        picture={{
          shape: choice === ROOM_START_MIND_MAP ? "mindmap" : "free",
        }}
        label={t("aria")}
      />
    );

  // 動きを減らす設定では、決定のはんこまで見える最初の決定の盤面で止める。
  const shown = reducedMotion
    ? (steps.find((step) => step.kind === "decide") ?? steps[0])
    : steps[index];
  const scene = shown ? boardSampleSceneAt(steps, shown.key) : null;
  if (!scene) return null;
  const overview = getLobbyFlowOverview(
    locale === "en" ? "en" : "ja",
    undefined,
    recipe.skippedSteps,
    startPhase,
  );
  const phase = overview.phases.find((item) => item.phase === scene.phase);
  const stepName = phase?.steps.find((step) => step.number === scene.key)?.name;
  return (
    <div className={styles.sample}>
      <BoardSampleStage
        picture={{ shape: "flow", scene }}
        label={t("aria")}
        data={{ "data-steps": stepKeys }}
      />
      <p aria-hidden="true" className={styles.caption}>
        {phase?.title}
        {stepName ? ` · ${stepName}` : null}
      </p>
    </div>
  );
}
