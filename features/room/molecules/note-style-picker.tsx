"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_HEIGHT,
  NOTE_WIDTH,
} from "@/contracts/board";
import { NOTE_STYLES, type NoteStyle } from "@/contracts/note-style";
import type { NoteColor } from "@/contracts/room-protocol";
import { bubbleNoteSize, StickyNote } from "@/features/notes";
import { useElementWidth } from "../logic/use-element-width";
import styles from "./note-style-picker.module.css";

// 見本の盤面の大きさ。付箋は盤面と同じ大きさで描き、枠の幅に合わせて縮める。
const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 192;

type SampleText = "free.1" | "free.3" | "short";
type Sample = {
  key: string;
  text: SampleText;
  color: NoteColor;
  x: number;
  y: number;
  // 手で貼ったような傾き（度）。
  tilt: number;
};

// 付箋は文の長さによらず同じ大きさ。ふきだしは文の長さで幅が変わるので、長さの違う文を並べる。
const SAMPLES: Record<NoteStyle, readonly Sample[]> = {
  sticky: [
    { key: "a", text: "free.1", color: "yellow", x: 40, y: 20, tilt: -5 },
    { key: "b", text: "short", color: "pink", x: 240, y: 26, tilt: 4 },
  ],
  bubble: [
    { key: "a", text: "free.1", color: "yellow", x: 44, y: 36, tilt: -4 },
    { key: "b", text: "short", color: "pink", x: 316, y: 26, tilt: 6 },
    { key: "c", text: "free.3", color: "cyan", x: 196, y: 116, tilt: -2 },
  ],
};

export type NoteStylePickerProps = {
  value: NoteStyle;
  onChange: (noteStyle: NoteStyle) => void;
  disabled?: boolean;
};

// フリーボードの付箋の形を、盤面と同じ見た目の見本から選ぶ。中身は押せる見本の radio の組で、
// 矢印キーでも選べる。付箋に名前は入れない。
export function NoteStylePicker({
  value,
  onChange,
  disabled = false,
}: NoteStylePickerProps) {
  const t = useTranslations("app.freeBoard.noteStyle");
  const name = useId();
  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className={styles.legend}>{t("legend")}</legend>
      <div className={styles.options}>
        {NOTE_STYLES.map((style) => (
          <label key={style} className={styles.option}>
            <input
              type="radio"
              name={name}
              value={style}
              checked={value === style}
              onChange={() => onChange(style)}
              className={styles.input}
            />
            <NoteStyleSample style={style} />
            <span className={styles.caption}>
              <span aria-hidden="true" className={styles.check}>
                <Check />
              </span>
              {t(style)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NoteStyleSample({ style }: { style: NoteStyle }) {
  const t = useTranslations("app.freeBoard.noteStyle");
  const board = useTranslations("app.boardSample");
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const width = useElementWidth(frame);
  const scale = width > 0 ? width / STAGE_WIDTH : 0.6;
  return (
    <div ref={setFrame} aria-hidden="true" className={styles.frame}>
      <div
        className={styles.stage}
        style={{
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `scale(${scale})`,
        }}
      >
        {SAMPLES[style].map((sample) => {
          const text =
            sample.text === "short" ? t("sample") : board(sample.text);
          const bubble =
            style === "bubble"
              ? bubbleNoteSize(text, NOTE_DEFAULT_FONT_SIZE, { bottomSpace: 8 })
              : null;
          return (
            <div
              key={sample.key}
              className={styles.note}
              style={{
                left: sample.x,
                top: sample.y,
                ["--tilt" as string]: `${sample.tilt}deg`,
              }}
            >
              <StickyNote
                noteId={`note-style-sample-${style}-${sample.key}`}
                color={sample.color}
                shape={style}
                width={bubble?.width ?? NOTE_WIDTH}
                height={bubble?.height ?? NOTE_HEIGHT}
              >
                <span
                  className={bubble ? styles.bubbleText : styles.stickyText}
                >
                  {text}
                </span>
              </StickyNote>
            </div>
          );
        })}
      </div>
    </div>
  );
}
