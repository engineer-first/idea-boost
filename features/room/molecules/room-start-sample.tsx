"use client";

import { Stamp } from "lucide-react";
import { useTranslations } from "next-intl";
import { listFlowSteps, type PhaseNumber } from "@/contracts/room-flow";
import {
  getRoomRecipe,
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
} from "@/contracts/room-recipes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  ROOM_START_DEFAULT,
  useRoomStartChoice,
} from "../logic/room-start-choice";
import styles from "./room-start-sample.module.css";

const OUTCOMES = [
  { phase: 1, key: "problem", color: "yellow" },
  { phase: 2, key: "question", color: "pink" },
  { phase: 3, key: "idea", color: "cyan" },
] as const satisfies readonly {
  phase: PhaseNumber;
  key: string;
  color: keyof typeof NOTE_COLOR_STYLES;
}[];

const MIND_MAP_BRANCHES = ["1", "2", "3"] as const;

const FREE_NOTES = [
  { key: "1", color: "yellow" },
  { key: "2", color: "pink" },
  { key: "3", color: "cyan" },
] as const;

// これから何をして、何が手に入るかを付箋の絵で見せる。初めての人の「何をするんだろう」を消すため、
// 決まった課題 → 決まった問い → 選ばれたアイデアに、やることの 1 行を添える。
// 選んだプリセットに合わせて、やること（外したステップ）や絵の形が変わる。付箋に人の名前は入れない。
export function RoomStartSample() {
  const t = useTranslations("app.createRoom.recipes.sample");
  const { choice } = useRoomStartChoice();

  // マインドマップは、テーマを真ん中に置き、右へ枝を伸ばした形を見せる。
  if (choice === ROOM_START_MIND_MAP)
    return (
      <div
        className={styles.board}
        data-shape="mindmap"
        role="img"
        aria-label={t("aria")}
      >
        <div className={styles.mindmap}>
          <span className={styles.note} style={noteStyle("yellow")}>
            {t("mindMap.center")}
          </span>
          <div className={styles.mindmapBranches}>
            {MIND_MAP_BRANCHES.map((key) => (
              <span
                key={key}
                className={styles.note}
                style={noteStyle("yellow")}
              >
                {t(`mindMap.${key}`)}
              </span>
            ))}
          </div>
        </div>
        <p className={styles.how}>{t("mindMap.how")}</p>
      </div>
    );

  if (choice === ROOM_START_FREE_BOARD)
    return (
      <div
        className={styles.board}
        data-shape="free"
        role="img"
        aria-label={t("aria")}
      >
        <div className={styles.free}>
          {FREE_NOTES.map(({ key, color }) => (
            <span key={key} className={styles.note} style={noteStyle(color)}>
              {t(`free.${key}`)}
            </span>
          ))}
        </div>
        <p className={styles.how}>{t("free.how")}</p>
      </div>
    );

  // アイデアだけ出すは、課題・問いを決めず、テーマに対するアイデアだけを出して選ぶ。
  const ideasOnly = choice === ROOM_START_IDEAS_ONLY;
  const recipe = getRoomRecipe(ideasOnly ? ROOM_START_DEFAULT : choice);
  // 決まった課題・問いの代わりに、ルームのテーマを上に置く。
  const outcomes = ideasOnly
    ? OUTCOMES.filter(({ phase }) => phase !== 1)
    : OUTCOMES;
  const kinds = (phase: PhaseNumber) =>
    new Set(
      listFlowSteps(recipe.skippedSteps)
        .filter((step) => step.phase === phase)
        .map((step) => step.kind),
    );
  const howOf = (phase: PhaseNumber) => {
    const kept = kinds(phase);
    return [
      t("how.write"),
      kept.has("group") && t("how.group"),
      kept.has("map") && t("how.map"),
      kept.has("vote") ? t("how.vote") : t("how.decide"),
    ]
      .filter(Boolean)
      .join(t("how.separator"));
  };

  return (
    <div className={styles.board} role="img" aria-label={t("aria")}>
      <ol className={styles.steps}>
        {outcomes.map(({ phase, key, color }) => (
          <li key={key} className={styles.step}>
            <span className={styles.note} style={noteStyle(color)}>
              <span className={styles.tag}>
                {ideasOnly && key === "question"
                  ? t("tags.theme")
                  : t(`tags.${key}`)}
              </span>
              <span>
                {ideasOnly && key === "question" ? t("theme") : t(key)}
                {key === "idea" && (
                  <span className={styles.stamp}>
                    <Stamp aria-hidden />
                    {t("decided")}
                  </span>
                )}
              </span>
              {!(ideasOnly && key === "question") && (
                <span className={styles.noteHow}>{howOf(phase)}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function noteStyle(color: keyof typeof NOTE_COLOR_STYLES) {
  const style = NOTE_COLOR_STYLES[color];
  return {
    backgroundColor: style.backgroundColor,
    color: style.foregroundColor,
  };
}
