import type { CSSProperties } from "react";
import { getPaperShadow } from "@/lib/paper-shadow";
import { SAMPLE_NOTE_COLORS } from "@/lib/sample-note-colors";
import { cn } from "@/lib/utils";
import styles from "./status-notes.module.css";

const { yellow, pink, cyan } = SAMPLE_NOTE_COLORS;
const noteStyle = (backgroundColor: string): CSSProperties => ({
  backgroundColor,
  boxShadow: getPaperShadow("status-note"),
});

export type StatusNotesProps = {
  /** waiting：3 枚が順に濃くなる。missing：真ん中の 1 枚ぶんが空いている。 */
  kind: "waiting" | "missing";
  /** 待ちを伝える文が画面に見えない所。動きを減らす設定でも、濃さだけをゆっくり変える。 */
  wordless?: boolean;
  /** small：1 行の知らせの頭に置く大きさ。 */
  size?: "default" | "small";
};

/** 待ちと「見つからない」を、3 枚の付箋の形で見せる絵。意味は周りの文や読み上げで伝える。 */
export function StatusNotes({
  kind,
  wordless = false,
  size = "default",
}: StatusNotesProps) {
  const missing = kind === "missing";
  return (
    <span
      aria-hidden="true"
      className={cn(
        styles.notes,
        size === "small" && styles.small,
        !missing && styles.waiting,
        !missing && wordless && styles.wordless,
      )}
    >
      <span className={styles.note} style={noteStyle(yellow)} />
      <span
        className={cn(styles.note, missing && styles.gap)}
        style={missing ? undefined : noteStyle(pink)}
      />
      <span className={styles.note} style={noteStyle(cyan)} />
    </span>
  );
}
