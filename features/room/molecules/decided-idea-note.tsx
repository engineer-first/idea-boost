import type { CSSProperties, ReactNode } from "react";
import { StickyNote } from "@/features/notes";
import { OUTCOME_NOTE_COLORS } from "../logic/outcome-note-colors";

export type DecidedIdeaNoteProps = {
  /** 影の出方を付箋ごとに少し変えるための識別子。 */
  noteId: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
};

// 決まったアイデアを、成果の画面と同じアイデアの黄色の付箋に決定のはんこを押した形で見せる。幅は置いた場所に、高さは中身に合わせる。
// はんこは飾りなので読み上げない。
export function DecidedIdeaNote({
  noteId,
  children,
  className,
  style,
}: DecidedIdeaNoteProps) {
  return (
    <StickyNote
      noteId={noteId}
      color={OUTCOME_NOTE_COLORS.idea}
      isDecided
      decidedLook="stamp"
      decisionPresentation="reference"
      className={className}
      style={{ width: "100%", height: "auto", ...style }}
    >
      {children}
    </StickyNote>
  );
}
