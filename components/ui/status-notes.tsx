import type { CSSProperties } from "react";
import { getPaperShadow } from "@/lib/paper-shadow";
import { SAMPLE_NOTE_COLORS } from "@/lib/sample-note-colors";
import { cn } from "@/lib/utils";

const { yellow, pink, cyan } = SAMPLE_NOTE_COLORS;
const noteStyle = (
  backgroundColor: string,
  animationDelay?: string,
): CSSProperties => ({
  backgroundColor,
  boxShadow: getPaperShadow("status-note"),
  animationDelay,
});

export type StatusNotesProps = {
  /** waiting：3 枚が順に濃くなる。missing：真ん中の 1 枚ぶんが空いている。 */
  kind: "waiting" | "missing";
  /** 待ちを伝える文が画面に見えない所。動きを減らす設定でも、濃さだけをゆっくり変える。 */
  wordless?: boolean;
  /** small：1 行の知らせの頭に置く大きさ。 */
  size?: "default" | "small";
};

/**
 * 待ちと「見つからない」を、3 枚の付箋の形で見せる絵。意味は周りの文や読み上げで伝える。
 * エラーと「見つからない」の画面はどのページも先に読み込むので、CSS Modules を使わない。
 * 使うと、同じファイルにまとまったほかの画面の CSS（圧縮後 21 KB）まで、公開ページの最初の表示の前に読み込む。
 */
export function StatusNotes({
  kind,
  wordless = false,
  size = "default",
}: StatusNotesProps) {
  const missing = kind === "missing";
  const note = cn(
    size === "small" ? "h-[11px] w-3.5" : "h-16 w-21",
    !missing && "motion-safe:animate-status-note motion-safe:opacity-25",
  );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex justify-center",
        size === "small" ? "gap-0.5" : "gap-4",
        // 動きを減らす設定では 3 枚とも止め、待ちを伝える文が見えない所だけ、全体の濃さをゆっくり変える。
        !missing && wordless && "motion-reduce:animate-status-breathe",
      )}
    >
      <span className={note} style={noteStyle(yellow)} />
      <span
        // 1 枚ぶんの空き。押せる枠や候補外の付箋に見えないよう、細く薄くする。
        className={cn(
          note,
          missing && "border border-dashed border-line-strong/55",
        )}
        style={missing ? undefined : noteStyle(pink, "200ms")}
      />
      <span className={note} style={noteStyle(cyan, "400ms")} />
    </span>
  );
}
