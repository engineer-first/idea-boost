"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { StickyNote } from "@/features/notes";
import { cn } from "@/lib/utils";
import type { WritingAidDraft } from "../logic/use-writing-aid-draft";
import styles from "./writing-aid.module.css";

/** 空の付箋と問いかけ。文は人が書き、Enter か「貼る」でマイ付箋に加える。 */
export function WritingAidNote({
  ask,
  cue,
  placeholder,
  focusKey = ask,
  draft,
  onPasted,
}: {
  ask: string;
  cue?: string;
  placeholder?: string;
  /** 変わったら、また書ける所に戻す。 */
  focusKey?: string;
  draft: WritingAidDraft;
  /** 付箋が保存された後。writing は、貼った人がまだこの付箋の所にいるか（ほかを書いていないか）。 */
  onPasted?: (writing: boolean) => void;
}) {
  const t = useTranslations("app.writingAid");
  const cueId = useId();
  const noteRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 問いかけが替わったときだけ動かす。
  useEffect(() => {
    textRef.current?.focus({ preventScroll: true });
    noteRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [focusKey]);

  const paste = () => {
    const note = noteRef.current;
    if (!note) return;
    const area = note.parentElement;
    draft.paste(note.getBoundingClientRect(), () =>
      onPasted?.(
        document.activeElement === document.body ||
          area?.contains(document.activeElement) === true,
      ),
    );
  };

  return (
    <div className="grid grid-cols-[auto_1fr] grid-rows-[auto_1fr] gap-x-4 gap-y-1.5 sm:min-h-[150px]">
      <div
        ref={noteRef}
        className={cn(
          styles.noteIn,
          "row-start-2 shrink-0 max-sm:mt-1.5 sm:row-span-2 sm:row-start-1",
        )}
      >
        <StickyNote noteId="writing-aid-draft" color={draft.color}>
          <textarea
            ref={textRef}
            aria-label={ask}
            aria-describedby={cue ? cueId : undefined}
            value={draft.value}
            maxLength={NOTE_CONTENT_MAX_LENGTH}
            placeholder={placeholder ?? t("placeholder")}
            readOnly={draft.saving}
            onChange={(event) => draft.onValueChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing ||
                event.keyCode === 229
              )
                return;
              event.preventDefault();
              if (!event.repeat) paste();
            }}
            className="size-full resize-none bg-transparent p-2 text-base leading-6 outline-none placeholder:text-foreground/50"
          />
        </StickyNote>
      </div>
      <div className="col-span-2 row-start-1 flex flex-col gap-1.5 sm:col-span-1 sm:col-start-2 sm:w-52">
        <p
          key={ask}
          className={cn(
            styles.rise,
            "text-lg leading-snug font-bold [word-break:auto-phrase]",
          )}
        >
          {ask}
        </p>
        {cue ? (
          <p
            key={cue}
            id={cueId}
            className={cn(
              styles.rise,
              "text-sm leading-relaxed text-muted-foreground [word-break:auto-phrase]",
            )}
          >
            {cue}
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        className="col-start-2 row-start-2 h-10 self-end justify-self-start px-5 font-bold max-sm:h-11"
        disabled={!draft.canPaste}
        onClick={paste}
      >
        {t("paste")}
      </Button>
    </div>
  );
}
