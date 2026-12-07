"use client";

import { ChevronDown, Clock, Stamp, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  listRoomRecipes,
  ROOM_RECIPE_TIME_LIMITS,
  ROOM_SCENES,
  ROOM_START_FREE_BOARD,
  type RoomRecipe,
  type RoomRecipeId,
  type RoomScene,
  type RoomStartChoice,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { FlowStepTrack } from "./flow-step-track";
import styles from "./room-recipe-picker.module.css";

const SAMPLE_COLORS = ["yellow", "pink", "cyan"] as const;

export type RoomRecipePickerProps = {
  // フォームに載せる名前。選んだ見本の ID がこの名前で送られる。
  name: string;
  disabled?: boolean;
};

// 部屋を作るときに流れの見本を選ぶ。ホームの作成・参加を 1 画面に収めるため、作成の欄には
// 選んだ見本を 1 行で出し、「変える」でダイアログを開く。開くと、いちばん合う見本を大きく、できあがりの例と並べ、
// ほかの見本は時間つきで小さく並べる。時間と場面で絞ると、合う中でいちばん長い見本を選び直す。
export function RoomRecipePicker({ name, disabled }: RoomRecipePickerProps) {
  const t = useTranslations("app.createRoom.recipes");
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>();
  const [scene, setScene] = useState<RoomScene | undefined>();
  const [open, setOpen] = useState(false);
  const recipes = listRoomRecipes({ maxMinutes, scene });
  const [selected, setSelected] = useState<RoomStartChoice>(
    recipes[0]?.id ?? "thorough",
  );
  const free = selected === ROOM_START_FREE_BOARD;
  const checked: RoomStartChoice | undefined =
    free || recipes.some((recipe) => recipe.id === selected)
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

  const current = recipes.find((recipe) => recipe.id === checked);
  const currentName = free
    ? t("freeBoard.name")
    : current
      ? t(`names.${current.id}`)
      : "";
  const currentMinutes = current
    ? t("minutes", { minutes: roomRecipeTotalMinutes(current) })
    : "";

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className="sr-only">{t("legend")}</legend>
      {/* 閉じていても選んだ見本を作成に渡す。 */}
      <input type="hidden" name={name} value={checked ?? "thorough"} />
      <button
        type="button"
        className={styles.toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          free
            ? t("changeFree", { name: currentName })
            : t("change", { name: currentName, minutes: currentMinutes })
        }
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.toggleLabel}>{t("legend")}</span>
        <b className={styles.toggleName}>{currentName}</b>
        {!free && <span className={styles.minutes}>{currentMinutes}</span>}
        <ChevronDown aria-hidden className={styles.chevron} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>{t("dialogTitle")}</DialogTitle>
          </DialogHeader>
          <div className={styles.body}>
            <div className={styles.filters}>
              <fieldset className={styles.chips}>
                <legend className="sr-only">{t("time")}</legend>
                <Clock aria-hidden className={styles.filterIcon} />
                {ROOM_RECIPE_TIME_LIMITS.map((limit) => (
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
                      listRoomRecipes({ maxMinutes, scene: candidate })
                        .length === 0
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
                      name={`${name}-option`}
                      value={recipe.id}
                      checked={checked === recipe.id}
                      onChange={() => setSelected(recipe.id)}
                      aria-label={labelOf(recipe)}
                      className="sr-only"
                    />
                    <span className={styles.summary}>
                      <span className={styles.heading}>
                        {top && (
                          <span className={styles.pill}>
                            {t("recommended")}
                          </span>
                        )}
                        <b className={styles.name}>{t(`names.${recipe.id}`)}</b>
                        <span className={styles.minutes}>
                          {t("minutes", {
                            minutes: roomRecipeTotalMinutes(recipe),
                          })}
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
                            const color =
                              NOTE_COLOR_STYLES[SAMPLE_COLORS[step]];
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
              {/* 流れを決めずに始める道。見本とは別の 1 行として最後に置く。 */}
              <label className={styles.option}>
                <input
                  type="radio"
                  name={`${name}-option`}
                  value={ROOM_START_FREE_BOARD}
                  checked={free}
                  onChange={() => setSelected(ROOM_START_FREE_BOARD)}
                  aria-label={`${t("freeBoard.name")} ${t("freeBoard.description")}`}
                  className="sr-only"
                />
                <span className={styles.summary}>
                  <span className={styles.heading}>
                    <b className={styles.name}>{t("freeBoard.name")}</b>
                  </span>
                  <span className={styles.description}>
                    {t("freeBoard.description")}
                  </span>
                </span>
              </label>
            </div>
            {!free && <p className={styles.later}>{t("later")}</p>}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button">{free ? t("doneFree") : t("done")}</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </fieldset>
  );
}
