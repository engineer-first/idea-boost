"use client";

import { Check, LoaderCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  RECIPE_CONSULT_SCENE_MAX_LENGTH,
  type RecipeConsultCard,
  type RecipeConsultState,
} from "@/contracts/recipe-consult";
import {
  getRoomRecipe,
  ROOM_RECIPES,
  roomRecipeFlowSteps,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import type { RoomRecipeId } from "@/contracts/room-start-choice";
import { AiNoTrainingNote } from "./ai-no-training-note";
import { FlowStepTrack } from "./flow-step-track";
import styles from "./recipe-consult-panel.module.css";

export type RecipeConsultPanelProps = {
  state: RecipeConsultState;
  pending: boolean;
  failed: boolean;
  // 相談を送れない（返事待ち・残り 0 回・つながっていない）。
  disabled: boolean;
  // 見本を当てられない（開始中・設定を変えられない）。
  applyDisabled: boolean;
  // いまの設定とそろう見本。押した結果が下の「全体の流れ」まで見えなくても分かるよう、形で示す。
  currentRecipeId?: RoomRecipeId | null;
  onConsult: (scene: string) => void;
  onApply: (
    recipeId: RoomRecipeId,
    axisLabels: RecipeConsultCard["axisLabels"],
  ) => void;
};

// 回数を使い切り、返事も 1 つも無いと、押せる物も読む物も無い欄が残るだけになる。
// 見本のチップから選べるので、欄も、欄を置く場所も出さない（待ち・失敗の直後は知らせを出すので残す）。
export function hasRecipeConsultContent({
  state,
  pending,
  failed,
}: Pick<RecipeConsultPanelProps, "state" | "pending" | "failed">): boolean {
  return (
    state.remaining > 0 || state.consultations.length > 0 || pending || failed
  );
}

// 開始待ちで「どんな場面？」を AI に相談し、返事を見本のカードで出す。
// あまり使われないので、ステップの並びの下に置く（2026-12-11 オーナーの指摘）。見本から直接
// 選ぶチップは、相談できないときの逃げ道でもあるので、別に残す（RecipeSampleChips）。
export function RecipeConsultPanel({
  state,
  pending,
  failed,
  disabled,
  applyDisabled,
  currentRecipeId = null,
  onConsult,
  onApply,
}: RecipeConsultPanelProps) {
  const t = useTranslations("app.lobbyFlow.consult");
  const recipeText = useTranslations("app.createRoom.recipes");
  const [scene, setScene] = useState("");
  const titleId = useId();
  const inputId = useId();
  const minutesOf = (recipeId: RoomRecipeId) =>
    recipeText("minutes", {
      minutes: roomRecipeTotalMinutes(getRoomRecipe(recipeId)),
    });
  // 新しい相談を上に出す。相談は追記だけなので、何回目かで識別できる。
  const consultations = state.consultations
    .map((consultation, order) => ({ consultation, order }))
    .reverse();
  if (!hasRecipeConsultContent({ state, pending, failed })) return null;

  return (
    <section aria-labelledby={titleId} className={styles.panel}>
      <div className={styles.heading}>
        <Sparkles aria-hidden className={styles.icon} />
        <h2 id={titleId} className={styles.title}>
          {t("title")}
        </h2>
        <span className={styles.remaining}>
          {t("remaining", { count: state.remaining })}
        </span>
      </div>
      {state.remaining > 0 && (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled && scene.trim()) onConsult(scene);
          }}
        >
          <label htmlFor={inputId} className="sr-only">
            {t("label")}
          </label>
          <input
            id={inputId}
            className={styles.input}
            value={scene}
            maxLength={RECIPE_CONSULT_SCENE_MAX_LENGTH}
            placeholder={t("placeholder")}
            autoComplete="off"
            onChange={(event) => setScene(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            className="h-11 px-3 text-sm"
            disabled={disabled || scene.trim() === ""}
            aria-busy={pending}
          >
            {pending ? (
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <Sparkles aria-hidden />
            )}
            {t("submit")}
          </Button>
        </form>
      )}
      {state.remaining > 0 && <AiNoTrainingNote />}
      {(pending || failed) && (
        <p role="status" className={styles.status}>
          {pending ? t("pending") : t("failed")}
        </p>
      )}
      {consultations.map(({ consultation, order }) => (
        <div key={`consultation-${order}`} className={styles.consultation}>
          <p className={styles.scene}>{consultation.scene}</p>
          <ul className={styles.cards}>
            {consultation.cards.map((card) => {
              const name = recipeText(`names.${card.recipeId}`);
              return (
                <li key={card.recipeId}>
                  <fieldset
                    aria-label={`${name} ${minutesOf(card.recipeId)}`}
                    className={styles.card}
                  >
                    <span className={styles.cardHeading}>
                      <b>{name}</b>
                      <span className={styles.minutes}>
                        {minutesOf(card.recipeId)}
                      </span>
                    </span>
                    <FlowStepTrack
                      skippedSteps={getRoomRecipe(card.recipeId).skippedSteps}
                      steps={roomRecipeFlowSteps(getRoomRecipe(card.recipeId))}
                      layout="stack"
                    />
                    <span className={styles.reason}>{card.reason}</span>
                    {card.axisLabels && (
                      <span className={styles.axes}>
                        <span aria-hidden>{t("axes", card.axisLabels)}</span>
                        <span className="sr-only">
                          {t("axesLabel", card.axisLabels)}
                        </span>
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      disabled={applyDisabled}
                      aria-pressed={currentRecipeId === card.recipeId}
                      className={`h-11 px-3 text-sm ${styles.apply}`}
                      onClick={() => onApply(card.recipeId, card.axisLabels)}
                    >
                      {currentRecipeId === card.recipeId && (
                        <Check aria-hidden />
                      )}
                      {t("apply")}
                    </Button>
                  </fieldset>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

export type RecipeSampleChipsProps = Pick<
  RecipeConsultPanelProps,
  "applyDisabled" | "currentRecipeId" | "onApply"
>;

// AI に相談せずに見本の流れを直接当てるチップ。いま当たっている見本を押された形で示す。
export function RecipeSampleChips({
  applyDisabled,
  currentRecipeId = null,
  onApply,
}: RecipeSampleChipsProps) {
  const t = useTranslations("app.lobbyFlow.consult");
  const recipeText = useTranslations("app.createRoom.recipes");
  const minutesOf = (recipeId: RoomRecipeId) =>
    recipeText("minutes", {
      minutes: roomRecipeTotalMinutes(getRoomRecipe(recipeId)),
    });
  return (
    <div className={styles.recipes}>
      <span className={styles.recipesLabel}>{t("recipes")}</span>
      {ROOM_RECIPES.map((recipe) => (
        <button
          key={recipe.id}
          type="button"
          className={styles.recipe}
          disabled={applyDisabled}
          aria-pressed={currentRecipeId === recipe.id}
          onClick={() => onApply(recipe.id, null)}
        >
          {recipeText(`names.${recipe.id}`)}
          <span className={styles.minutes}>{minutesOf(recipe.id)}</span>
        </button>
      ))}
    </div>
  );
}
