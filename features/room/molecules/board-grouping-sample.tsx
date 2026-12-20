"use client";

import { MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import { NoteGroupCard, StickyNote } from "@/features/notes";
import {
  GROUPING_SAMPLE_END_MS,
  GROUPING_SAMPLE_STAGE,
  groupingSampleAt,
} from "../logic/grouping-sample";
import { useElementWidth } from "../logic/use-element-width";
import styles from "./board-grouping-sample.module.css";

// 見本の付箋（会議のこと 2 枚・人のこと 2 枚）。
const TEXT_INDEXES = [0, 3, 2, 4] as const;
const AUTO_NAMES = ["a", "b"] as const;

export type BoardGroupingSampleProps = {
  /** still: まとまった形で止める / wait: 動く前の形 / play: 繰り返し動かす。 */
  status: "still" | "wait" | "play";
  /** 絵の読み上げの名前。 */
  label: string;
};

/** 付箋を近くに寄せると、枠と名前が自動で付くところを見せる。付箋と枠は盤面の本物の部品。 */
export function BoardGroupingSample({
  status,
  label,
}: BoardGroupingSampleProps) {
  const t = useTranslations("app.boardSample");
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const frameWidth = useElementWidth(frame);
  const scale = frameWidth > 0 ? frameWidth / GROUPING_SAMPLE_STAGE.width : 0.6;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (status !== "play") return;
    let request = 0;
    let startedAt: number | null = null;
    const tick = (now: number) => {
      startedAt ??= now;
      setElapsed(now - startedAt);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      setElapsed(0);
    };
  }, [status]);

  const allTexts = t.raw("notes.1") as string[];
  const { notes, groups, draggingId, cursor, opacity } = groupingSampleAt(
    status === "still" ? GROUPING_SAMPLE_END_MS : elapsed,
    TEXT_INDEXES.map((index) => allTexts[index]),
  );
  return (
    <div ref={setFrame} className={styles.frame}>
      <div
        role="img"
        aria-label={label}
        className={styles.stage}
        style={{ ...GROUPING_SAMPLE_STAGE, opacity, scale }}
      >
        {groups.map((group, index) => (
          <NoteGroupCard
            key={group.id}
            group={group}
            name={t(`autoGroups.${AUTO_NAMES[index]}`)}
            canGroupNote={false}
            onUpdateName={() => {}}
          />
        ))}
        {notes.map((note) => (
          <div
            key={note.id}
            className={styles.note}
            style={{
              translate: `${note.x}px ${note.y}px`,
              zIndex: note.id === draggingId ? 1 : undefined,
            }}
          >
            <StickyNote
              noteId={note.id}
              color={note.color}
              width={NOTE_WIDTH}
              height={getNoteHeight(note.content, note.fontSize)}
              isLifted={note.id === draggingId}
              className={styles.noteBody}
            >
              {note.content}
            </StickyNote>
          </div>
        ))}
        {status === "still" ? null : (
          <MousePointer2
            aria-hidden="true"
            className={styles.cursor}
            size={44}
            style={{ translate: `${cursor.x}px ${cursor.y}px`, zIndex: 2 }}
          />
        )}
      </div>
    </div>
  );
}
