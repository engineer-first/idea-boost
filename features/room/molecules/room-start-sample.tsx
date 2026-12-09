"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  type FlowStep,
  listFlowSteps,
  type PhaseNumber,
} from "@/contracts/room-flow";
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

  if (!recipe)
    return (
      <BoardSampleStage
        picture={{
          shape: choice === ROOM_START_MIND_MAP ? "mindmap" : "free",
        }}
        label={t("aria")}
      />
    );

  const overview = getLobbyFlowOverview(
    locale === "en" ? "en" : "ja",
    undefined,
    recipe.skippedSteps,
    startPhase,
  );
  // プリセットを変えたら、送る位置ごと作り直して最初から見せる。
  return (
    <FlowStartSample
      key={stepKeys}
      steps={steps}
      reducedMotion={reducedMotion}
      label={t("aria")}
      phaseTitle={(phase) =>
        overview.phases.find((item) => item.phase === phase)?.title
      }
      stepName={(key) =>
        overview.phases
          .flatMap((phase) => phase.steps)
          .find((step) => step.number === key)?.name
      }
    />
  );
}

function FlowStartSample({
  steps,
  reducedMotion,
  label,
  phaseTitle,
  stepName,
}: {
  steps: readonly FlowStep[];
  reducedMotion: boolean;
  label: string;
  phaseTitle: (phase: PhaseNumber) => string | undefined;
  stepName: (key: string) => string | undefined;
}) {
  // 1 周だけ送り、最後のステップ（最後の決定）で止める。動き続けないようにする。
  const [index, setIndex] = useState(0);
  const last = steps.length - 1;
  const done = index >= last;
  useEffect(() => {
    if (reducedMotion || done) return;
    const timer = setInterval(
      () => setIndex((current) => Math.min(current + 1, last)),
      ROOM_START_SAMPLE_SCENE_MS,
    );
    return () => clearInterval(timer);
  }, [reducedMotion, done, last]);
  // 動きを減らす設定では、決定のはんこまで見える最初の決定の盤面で止める。
  const shown = reducedMotion
    ? (steps.find((step) => step.kind === "decide") ?? steps[0])
    : steps[index];
  const scene = shown ? boardSampleSceneAt(steps, shown.key) : null;
  if (!scene) return null;
  const name = stepName(scene.key);
  return (
    <div className={styles.sample}>
      <BoardSampleStage
        picture={{ shape: "flow", scene }}
        label={label}
        data={{ "data-steps": steps.map((step) => step.key).join(" ") }}
      />
      <p aria-hidden="true" className={styles.caption}>
        {phaseTitle(scene.phase)}
        {name ? ` · ${name}` : null}
      </p>
    </div>
  );
}
