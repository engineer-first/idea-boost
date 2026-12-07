"use client";

import { Clock, Stamp, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  listRoomRecipes,
  ROOM_SCENES,
  type RoomRecipe,
  type RoomRecipeId,
  type RoomScene,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { FlowStepTrack } from "./flow-step-track";
import styles from "./room-recipe-picker.module.css";

const TIME_LIMITS = [15, 30, 60] as const;
const SAMPLE_COLORS = ["yellow", "pink", "cyan"] as const;

export type RoomRecipePickerProps = {
  // フォームに載せる名前。選んだ見本の ID がこの名前で送られる。
  name: string;
  disabled?: boolean;
};

// 部屋を作るときに流れの見本を選ぶ。いちばん合う見本を大きく、できあがりの例と並べ、
// ほかの見本は時間つきで小さく並べる。時間と場面で絞ると、合う中でいちばん長い見本を選び直す。
export function RoomRecipePicker({ name, disabled }: RoomRecipePickerProps) {
  const t = useTranslations("app.createRoom.recipes");
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>();
  const [scene, setScene] = useState<RoomScene | undefined>();
  const recipes = listRoomRecipes({ maxMinutes, scene });
  const [selected, setSelected] = useState<RoomRecipeId>(
    recipes[0]?.id ?? "thorough",
  );
  const checked = recipes.some((recipe) => recipe.id === selected)
    ? selected
    : recipes[0]?.id;

  function filter(next: { maxMinutes?: number; scene?: RoomScene }) {
    setMaxMinutes(next.maxMinutes);
    setScene(next.scene);
    const top = listRoomRecipes(next)[0];
    if (top) setSelected(top.id);
  }

  const phaseNames = { 1: t("phases.1"), 2: t("phases.2"), 3: t("phases.3") };
  const labelOf = (recipe: RoomRecipe) =>
    `${t(`names.${recipe.id}`)} ${t("minutes", {
      minutes: roomRecipeTotalMinutes(recipe),
    })} ${t(`descriptions.${recipe.id}`)}`;

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className={styles.legend}>{t("legend")}</legend>
      <div className={styles.filters}>
        <fieldset className={styles.chips}>
          <legend className="sr-only">{t("time")}</legend>
          <Clock aria-hidden className={styles.filterIcon} />
          {TIME_LIMITS.map((limit) => (
            <button
              key={limit}
              type="button"
              className={styles.chip}
              aria-pressed={maxMinutes === limit}
              disabled={
                listRoomRecipes({ maxMinutes: limit, scene }).length === 0
              }
              onClick={() =>
                filter({
                  maxMinutes: maxMinutes === limit ? undefined : limit,
                  scene,
                })
              }
            >
              {t("minutes", { minutes: limit })}
            </button>
          ))}
        </fieldset>
        <fieldset className={styles.chips}>
          <legend className="sr-only">{t("scene")}</legend>
          <Users aria-hidden className={styles.filterIcon} />
          {ROOM_SCENES.map((candidate) => (
            <button
              key={candidate}
              type="button"
              className={styles.chip}
              aria-pressed={scene === candidate}
              disabled={
                listRoomRecipes({ maxMinutes, scene: candidate }).length === 0
              }
              onClick={() =>
                filter({
                  maxMinutes,
                  scene: scene === candidate ? undefined : candidate,
                })
              }
            >
              {t(`scenes.${candidate}`)}
            </button>
          ))}
        </fieldset>
      </div>
      <div className={styles.options}>
        {recipes.map((recipe, index) => {
          const top = index === 0;
          return (
            <label
              key={recipe.id}
              className={top ? styles.topOption : styles.option}
            >
              <input
                type="radio"
                name={name}
                value={recipe.id}
                checked={checked === recipe.id}
                onChange={() => setSelected(recipe.id)}
                aria-label={labelOf(recipe)}
                className="sr-only"
              />
              <span className={styles.summary}>
                <span className={styles.heading}>
                  {top && (
                    <span className={styles.pill}>{t("recommended")}</span>
                  )}
                  <b className={styles.name}>{t(`names.${recipe.id}`)}</b>
                  <span className={styles.minutes}>
                    {t("minutes", { minutes: roomRecipeTotalMinutes(recipe) })}
                  </span>
                </span>
                <FlowStepTrack
                  skippedSteps={recipe.skippedSteps}
                  phaseNames={top ? phaseNames : undefined}
                  layout={top ? "row" : "stack"}
                />
                <span className={styles.description}>
                  {t(`descriptions.${recipe.id}`)}
                </span>
              </span>
              {top && (
                <span
                  className={styles.sample}
                  role="img"
                  aria-label={t("sample.aria")}
                >
                  {(["problem", "question", "idea"] as const).map(
                    (key, step) => {
                      const color = NOTE_COLOR_STYLES[SAMPLE_COLORS[step]];
                      return (
                        <span
                          key={key}
                          className={styles.sampleNote}
                          style={{
                            backgroundColor: color.backgroundColor,
                            color: color.foregroundColor,
                          }}
                        >
                          {t(`sample.${key}`)}
                          {key === "idea" && (
                            <span className={styles.stamp}>
                              <Stamp aria-hidden />
                              {t("sample.decided")}
                            </span>
                          )}
                        </span>
                      );
                    },
                  )}
                </span>
              )}
            </label>
          );
        })}
      </div>
      <p className={styles.later}>{t("later")}</p>
    </fieldset>
  );
}
