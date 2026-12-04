import { useTranslations } from "next-intl";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "../logic/note-color";

// 「この色の付箋はこの人」と分かるための色見本。付箋と同じ地の色で塗り、淡い色でも白に
// 溶けないよう同じ系統の濃い色で縁取る。読み上げには見えない文字で色の名前を伝え、
// 押せる行では読み上げ名が中身を上書きするため、その文字を説明（aria-describedby）として参照する。
export function MemberColorChip({
  color,
  id,
}: {
  color: NoteColor;
  /** 色の名前の文字の id。押せる行の aria-describedby から参照する。 */
  id?: string;
}) {
  const t = useTranslations("app.members");
  const colorNames = useTranslations("app.boardMemberRemoval.colors");
  const style = NOTE_COLOR_STYLES[color];
  return (
    <span className="inline-flex shrink-0" data-testid="member-color-chip">
      <span
        aria-hidden="true"
        className="inline-block size-5 rounded-note border"
        style={{
          backgroundColor: style.backgroundColor,
          borderColor: style.accentColor,
        }}
      />
      <span id={id} className="sr-only">
        {t("noteColor", { color: colorNames(color) })}
      </span>
    </span>
  );
}
