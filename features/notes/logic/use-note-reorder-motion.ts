import { type RefObject, useLayoutEffect, useRef } from "react";
import type { Note } from "./notes-reducer";

/** 一覧の付箋が消えた・並びが変わったとき、残りの付箋を前の位置から滑らせる。末尾に足しただけなら動かさない。 */
export function useNoteReorderMotion(
  listRef: RefObject<HTMLElement | null>,
  notes: readonly Note[],
): void {
  const previousNoteTopsRef = useRef(new Map<string, number>());
  const noteAnimationsRef = useRef(new Map<HTMLElement, Animation>());
  const noteOrderKey = JSON.stringify(notes.map((note) => note.id));

  useLayoutEffect(() => {
    const elementsById = new Map<string, HTMLElement>();
    for (const element of Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-note-id]") ?? [],
    )) {
      const noteId = element.dataset.noteId;
      if (noteId) elementsById.set(noteId, element);
    }
    const elements = (JSON.parse(noteOrderKey) as string[]).flatMap(
      (noteId) => {
        const element = elementsById.get(noteId);
        return element ? [element] : [];
      },
    );
    const nextTops = new Map<string, number>();
    const reduceMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    for (const element of elements) {
      const noteId = element.dataset.noteId;
      if (!noteId) continue;
      // スクロールや追加アニメーションに影響されない、一覧内のレイアウト位置を読む。
      nextTops.set(noteId, element.offsetTop);
    }
    const previousTops = previousNoteTopsRef.current;
    const isAppend =
      nextTops.size > previousTops.size &&
      Array.from(previousTops.keys()).every(
        (id, index) => elements[index]?.dataset.noteId === id,
      );
    // geometryを全件readしてからanimationを開始し、各行のread/write反復を避ける。
    for (const element of elements) {
      const noteId = element.dataset.noteId;
      if (!noteId) continue;
      const top = nextTops.get(noteId);
      if (top === undefined) continue;
      const previousTop = previousTops.get(noteId);
      const delta = previousTop === undefined ? 0 : previousTop - top;
      if (!reduceMotion && !isAppend && delta !== 0) {
        const animation = element.animate?.(
          [
            { transform: `translateY(${delta}px)` },
            { transform: "translateY(0)" },
          ],
          { duration: 160, easing: "ease-out" },
        );
        if (animation) {
          noteAnimationsRef.current.set(element, animation);
          animation.onfinish = () => {
            if (noteAnimationsRef.current.get(element) === animation) {
              noteAnimationsRef.current.delete(element);
            }
          };
        }
      }
    }
    previousNoteTopsRef.current = nextTops;
    return () => {
      // 並びが続けて変わった場合は前の FLIP を止めてから新しい位置を測る。
      for (const animation of noteAnimationsRef.current.values()) {
        animation.cancel();
      }
      noteAnimationsRef.current.clear();
    };
  }, [listRef, noteOrderKey]);
}
