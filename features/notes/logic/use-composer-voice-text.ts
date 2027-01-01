import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useRef,
  useState,
} from "react";
import { appendVoiceText, endsSentence } from "./voice-text";

/** 声で書いた文を、書く欄の文へ足す。付箋にはせず、本人が直して Enter で出す。 */
export function useComposerVoiceText({
  speechLang,
  composingRef,
  setValue,
}: {
  speechLang: string;
  /** 日本語を変換している間か。 */
  composingRef: RefObject<boolean>;
  setValue: Dispatch<SetStateAction<string>>;
}) {
  // 聞き取りの途中の文。欄の続きに薄く見せるだけで、付箋には入れない。
  const [interim, setInterim] = useState("");
  // 入力欄の文に声で書いた分が入っているか（最後に声で足した文）。付箋にしたときに数えるだけで、本文は送らない。
  const voiceTextRef = useRef<string | null>(null);
  // 声の文が句点で終わったときの、欄の文。欄がそのままなら、次の声との間に句点を入れる。
  const sentenceEndsRef = useRef(new Set<string>());
  // 日本語を変換している間に確定した声の文。変換を壊さないよう、変換が終わってから足す。
  const pendingTextsRef = useRef<string[]>([]);

  const append = useCallback(
    (texts: readonly string[]) => {
      setValue((value) => {
        const sentenceEnds = sentenceEndsRef.current;
        const next = texts.reduce((current, text) => {
          const appended = appendVoiceText(
            current,
            text,
            speechLang,
            sentenceEnds.has(current),
          );
          if (appended !== current && endsSentence(text))
            sentenceEnds.add(appended);
          return appended;
        }, value);
        // 実際に足せた分（字数の上限で切れた後）を、声から書いた印にする。
        const added = next.slice(value.length).trim();
        if (added) voiceTextRef.current = added;
        return next;
      });
    },
    [setValue, speechLang],
  );
  const add = useCallback(
    (text: string) => {
      if (composingRef.current) pendingTextsRef.current.push(text);
      else append([text]);
    },
    [append, composingRef],
  );

  return {
    add,
    setInterim,
    interimTail: (value: string) =>
      interim
        ? appendVoiceText(value, interim, speechLang).slice(value.length)
        : "",
    /** 変換が終わった。待たせた声の文を足す。 */
    flush: () => {
      const pending = pendingTextsRef.current;
      if (pending.length === 0) return;
      pendingTextsRef.current = [];
      append(pending);
    },
    /** 手で書き換えた。声で足した文を消したり打ち直したりしたら、声から書いた付箋として数えない。 */
    noteEdited: (value: string) => {
      const voiceText = voiceTextRef.current;
      if (voiceText !== null && !value.includes(voiceText))
        voiceTextRef.current = null;
    },
    /** 付箋にした。声から書いた文が入っていたかを返し、次の付箋のために忘れる。 */
    takeForNote: (value: string): boolean => {
      const voiceText = voiceTextRef.current;
      voiceTextRef.current = null;
      sentenceEndsRef.current.clear();
      return voiceText !== null && value.includes(voiceText);
    },
  };
}
