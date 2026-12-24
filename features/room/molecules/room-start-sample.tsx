"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { boardFlowStepsOf, stepNameKeyOf } from "@/contracts/flow-steps";
import type { FlowStep } from "@/contracts/room-flow";
import { getRoomRecipe, roomRecipeFlowSteps } from "@/contracts/room-recipes";
import {
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
} from "@/contracts/room-start-choice";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { boardSampleSceneAt } from "../logic/board-sample-scene";
import {
  ROOM_START_DEFAULT,
  useRoomStartChoice,
} from "../logic/room-start-choice";
import { usePrefersReducedMotion } from "../logic/use-prefers-reduced-motion";
import { useWideHome } from "../logic/use-wide-home";
import {
  BOARD_SAMPLE_PHASE_COLORS,
  BoardSampleStage,
} from "./board-sample-stage";
import styles from "./room-start-sample.module.css";
import { STEP_KIND_ICONS } from "./step-kind-icons";

// ホームの作成の欄の下で、選んだプリセットのルームの盤面を見せる。流れのあるプリセットは
// ステップの順に静かに送り（予告の帯や操作は出さない）、動きを減らす設定では送らずに
// 最初のフェーズの決定の盤面で止める。フリーボードとマインドマップはそれぞれの形を見せる。
// 付箋に人の名前は入れない。
// 絵の上に、いま見せているステップの名前を、ルームの中と同じ名前と種類のアイコンで出し、絵と
// 一緒に切り替える（2026-12-11 オーナーの依頼）。フェーズの題（問いの整理など）は添えない。
// 12/10 に「問いの整理・問い共有」と並べたら、何の名前か伝わらなかった。
// PC の幅では、名前の横に流れの全体の表（課題・問い・アイデアの 3 段）を置き、いまの段とステップを
// 示す。最後のステップの後は最初へ戻ってくり返す（2026-12-23 オーナーの決定）。狭い幅は 1 周で止める。
export const ROOM_START_SAMPLE_SCENE_MS = 2400;
// くり返すときの最後のステップは、決定のはんこを見終わるまで長めに見せる。
export const ROOM_START_SAMPLE_LAST_SCENE_MS = 3800;

export function RoomStartSample() {
  const t = useTranslations("app.createRoom.recipes.sample");
  const { choice } = useRoomStartChoice();
  const reducedMotion = usePrefersReducedMotion();
  const ideasOnly = choice === ROOM_START_IDEAS_ONLY;
  const flow =
    choice !== ROOM_START_FREE_BOARD && choice !== ROOM_START_MIND_MAP;
  const recipe = flow
    ? getRoomRecipe(ideasOnly ? ROOM_START_DEFAULT : choice)
    : null;
  const startPhase = ideasOnly ? 3 : 1;
  // 作るルームと同じ並び（問いのグループ化を持つ見本は、それを足した並び）で送る。
  const steps = recipe
    ? boardFlowStepsOf(
        roomRecipeFlowSteps(recipe, startPhase),
        recipe.skippedSteps,
        startPhase,
      )
    : [];
  const stepKeys = steps.map((step) => step.key).join(" ");

  if (!recipe)
    return (
      <div className={styles.sample}>
        <div className={styles.board}>
          <BoardSampleStage
            fit="home"
            picture={{
              shape: choice === ROOM_START_MIND_MAP ? "mindmap" : "free",
            }}
            label={t("aria")}
          />
        </div>
      </div>
    );

  // プリセットを変えたら、送る位置ごと作り直して最初から見せる。
  return (
    <FlowStartSample
      key={stepKeys}
      steps={steps}
      reducedMotion={reducedMotion}
      label={t("aria")}
    />
  );
}

function FlowStartSample({
  steps,
  reducedMotion,
  label,
}: {
  steps: readonly FlowStep[];
  reducedMotion: boolean;
  label: string;
}) {
  const names = useTranslations("app.boardLocation.fullSteps");
  const loops = useWideHome();
  // null は、まだ何も送っていない・表のステップも押していない状態。
  const [index, setIndex] = useState<number | null>(null);
  const last = steps.length - 1;
  // 動きを減らす設定では、決定のはんこまで見える最初の決定の盤面で止める。
  const firstDecide = steps.findIndex((step) => step.kind === "decide");
  const current = index ?? (reducedMotion ? Math.max(firstDecide, 0) : 0);
  // 狭い幅では 1 周だけ送り、最後のステップ（最後の決定）で止める。
  const playing = !reducedMotion && (loops || current < last);
  const sceneMs =
    loops && current === last
      ? ROOM_START_SAMPLE_LAST_SCENE_MS
      : ROOM_START_SAMPLE_SCENE_MS;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () => setIndex(current === last ? 0 : current + 1),
      sceneMs,
    );
    return () => clearTimeout(timer);
  }, [playing, current, last, sceneMs]);
  const shown = steps[current];
  // 盤面の付箋は描くのが重い。くり返すかどうかだけが変わったときは描き直さない。
  const board = useMemo(() => {
    const scene = shown ? boardSampleSceneAt(steps, shown.key) : null;
    return scene ? (
      <BoardSampleStage
        fit="home"
        picture={{ shape: "flow", scene }}
        label={label}
        data={{ "data-steps": steps.map((step) => step.key).join(" ") }}
      />
    ) : null;
  }, [steps, shown, label]);
  if (!shown || !board) return null;
  const Icon = STEP_KIND_ICONS[shown.kind];
  return (
    <div className={styles.sample}>
      <div className={styles.now}>
        <StepMap
          steps={steps}
          current={current}
          sceneMs={playing ? sceneMs : undefined}
          onSelect={setIndex}
        />
        <p className={styles.stepName} data-kind={shown.kind}>
          <span className={styles.stepIcon}>
            <Icon aria-hidden />
          </span>
          {names(stepNameKeyOf(shown) as "1-1")}
        </p>
      </div>
      <div className={styles.board}>{board}</div>
    </div>
  );
}

// 流れの全体の表。フェーズを段に重ね、盤面の付箋と同じ色で塗って、いまの段とステップを目立たせる。
// 飾りなので読み上げにも Tab の移動にも出さない。マウスで押すと、そのステップの盤面へ移る。
function StepMap({
  steps,
  current,
  sceneMs,
  onSelect,
}: {
  steps: readonly FlowStep[];
  current: number;
  // いまのステップを見せる時間。送っていないときは渡さず、進みのバーを出さない。
  sceneMs?: number;
  onSelect: (index: number) => void;
}) {
  const t = useTranslations("app.createRoom.recipes.phases");
  const phases = [...new Set(steps.map((step) => step.phase))];
  return (
    <div aria-hidden className={styles.map}>
      {phases.map((phase) => (
        <div
          key={phase}
          className={styles.phase}
          data-phase={phase}
          data-current={steps[current]?.phase === phase || undefined}
          style={
            {
              "--phase-color":
                NOTE_COLOR_STYLES[BOARD_SAMPLE_PHASE_COLORS[phase]]
                  .backgroundColor,
            } as CSSProperties
          }
        >
          <b className={styles.phaseName}>{t(`${phase}`)}</b>
          {steps.map((step, index) => {
            if (step.phase !== phase) return null;
            const Icon = STEP_KIND_ICONS[step.kind];
            return (
              <button
                key={step.key}
                type="button"
                tabIndex={-1}
                className={styles.step}
                data-step={step.key}
                data-kind={step.kind}
                data-current={index === current || undefined}
                data-done={index < current || undefined}
                // 読み上げに出さない飾りなので、押してもフォーカスを移さない。
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onSelect(index)}
              >
                <Icon />
                {index === current && sceneMs !== undefined && (
                  <span
                    className={styles.progress}
                    style={{ animationDuration: `${sceneMs}ms` }}
                  />
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
