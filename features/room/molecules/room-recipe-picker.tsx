"use client";

import { ArrowRight, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import {
  getRoomRecipe,
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  type RoomStartChoice,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import {
  ROOM_START_DEFAULT,
  ROOM_START_PRESETS,
  useRoomStartChoice,
} from "../logic/room-start-choice";
import { FlowStepTrack } from "./flow-step-track";
import styles from "./room-recipe-picker.module.css";

export type RoomRecipePickerProps = {
  // フォームに載せる名前。選んだプリセットの ID がこの名前で送られる。
  name: string;
  disabled?: boolean;
};

// ルームを作るときの流れ。初めての人は何も選ばずに主ボタンで作れば、すべてのステップの流れになる。
// 慣れた人だけが「自分でカスタマイズ」を開き、プリセットを選ぶ。主役の所には時間を出さず、
// 開いたプリセットの所だけに時間を出す（2026-12-08 のオーナーの決定）。
export function RoomRecipePicker({ name, disabled }: RoomRecipePickerProps) {
  const t = useTranslations("app.createRoom.recipes");
  const { choice, setChoice } = useRoomStartChoice();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  // 選んでいるプリセットと書きかけのテーマを持って、同じタブで組み立てる画面へ移る。
  const openCustom = () => {
    const form = toggleRef.current?.form;
    const name = form ? String(new FormData(form).get("name") ?? "") : "";
    const params = new URLSearchParams({ base: choice });
    if (name.trim()) params.set("name", name);
    router.push(`/home/flow?${params.toString().replaceAll("+", "%20")}`);
  };
  const panelId = useId();
  const phaseNames = { 1: t("phases.1"), 2: t("phases.2"), 3: t("phases.3") };

  const nameOf = (id: RoomStartChoice) =>
    id === ROOM_START_FREE_BOARD
      ? t("freeBoard.name")
      : id === ROOM_START_IDEAS_ONLY
        ? t("ideasOnly.name")
        : t(`names.${id}`);
  const descriptionOf = (id: RoomStartChoice) =>
    id === ROOM_START_FREE_BOARD
      ? t("freeBoard.description")
      : id === ROOM_START_IDEAS_ONLY
        ? t("ideasOnly.description")
        : t(`descriptions.${id}`);
  const minutesOf = (id: RoomStartChoice) => {
    if (id === ROOM_START_FREE_BOARD) return null;
    const flow = startFlowOf(id);
    return t("minutes", {
      minutes: roomRecipeTotalMinutes(flow.recipe, flow.startPhase),
    });
  };

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className="sr-only">{t("legend")}</legend>
      {/* 閉じていても選んだプリセットを作成に渡す。 */}
      <input type="hidden" name={name} value={choice} />
      <button
        ref={toggleRef}
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronRight aria-hidden className={styles.chevron} />
        {t("customize")}
      </button>
      <div id={panelId} className={styles.panel} hidden={!open}>
        {open && (
          <>
            <div className={styles.options}>
              {ROOM_START_PRESETS.map((id) => {
                const minutes = minutesOf(id);
                return (
                  <label key={id} className={styles.option}>
                    <input
                      type="radio"
                      name={`${name}-option`}
                      value={id}
                      checked={choice === id}
                      onChange={() => setChoice(id)}
                      aria-label={[nameOf(id), minutes, descriptionOf(id)]
                        .filter(Boolean)
                        .join(" ")}
                      className="sr-only"
                    />
                    <span className={styles.heading}>
                      <b className={styles.name}>{nameOf(id)}</b>
                      {id === ROOM_START_DEFAULT && (
                        <span className={styles.pill}>{t("sameAsMain")}</span>
                      )}
                      {minutes && (
                        <span className={styles.minutes}>{minutes}</span>
                      )}
                    </span>
                    <span className={styles.description}>
                      {descriptionOf(id)}
                    </span>
                    {id !== ROOM_START_FREE_BOARD && (
                      <FlowStepTrack
                        skippedSteps={startFlowOf(id).recipe.skippedSteps}
                        startPhase={startFlowOf(id).startPhase}
                        phaseNames={phaseNames}
                        layout="row"
                      />
                    )}
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              className={styles.custom}
              onClick={openCustom}
            >
              <span className={styles.customText}>
                <b className={styles.name}>{t("custom.name")}</b>
                <span className={styles.description}>
                  {t("custom.description")}
                </span>
              </span>
              <ArrowRight aria-hidden className={styles.customArrow} />
            </button>
            <p className={styles.later}>{t("later")}</p>
          </>
        )}
      </div>
      {/* 選んだプリセットを、一覧の下（押した所より後ろ）に出し、選んでも一覧をずらさない。
          読み上げの領域は常に置き、文だけを入れ替える。「戻す」は領域の外に置く。
          ホームの連携結果のお知らせ（role="status"）と重ねないよう、役割は付けず aria-live だけにする。 */}
      <div className={styles.current}>
        <p aria-live="polite">
          {choice === ROOM_START_DEFAULT
            ? ""
            : t("current", { name: nameOf(choice) })}
        </p>
        {choice !== ROOM_START_DEFAULT && (
          <button
            type="button"
            className={styles.reset}
            aria-label={t("resetAria", { name: nameOf(ROOM_START_DEFAULT) })}
            onClick={() => {
              setChoice(ROOM_START_DEFAULT);
              // 押したボタンが消えるので、キーボードの位置を入口へ戻す。
              toggleRef.current?.focus();
            }}
          >
            {t("reset")}
          </button>
        )}
      </div>
    </fieldset>
  );
}

// アイデアだけ出すは、課題からアイデアまでの見本のうち、アイデアのフェーズだけを行う。
function startFlowOf(
  id: Exclude<RoomStartChoice, typeof ROOM_START_FREE_BOARD>,
) {
  return id === ROOM_START_IDEAS_ONLY
    ? { recipe: getRoomRecipe(ROOM_START_DEFAULT), startPhase: 3 as const }
    : { recipe: getRoomRecipe(id), startPhase: 1 as const };
}
