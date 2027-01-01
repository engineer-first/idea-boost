const FLY_MS = 420;
const MAX_FRAMES = 30;

/**
 * 貼った付箋を、書いた所からマイ付箋の一覧の置き場へ動かす。一覧に出るまで数フレーム待つ。
 * 続けて書けるよう、一覧へは送らない（狭い画面で補助が見えなくなる）。
 */
export function flyNoteToList(noteId: string, from: DOMRect) {
  let frames = 0;
  const run = () => {
    const note = document.querySelector<HTMLElement>(
      `[data-testid="private-notes-list"] [data-slot="sticky-note"][data-note-id="${CSS.escape(noteId)}"]`,
    );
    if (!note) {
      frames += 1;
      if (frames < MAX_FRAMES) requestAnimationFrame(run);
      return;
    }
    if (
      !note.animate ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const to = note.getBoundingClientRect();
    note.animate(
      [
        {
          transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`,
          zIndex: 50,
        },
        { transform: "none", zIndex: 50 },
      ],
      { duration: FLY_MS, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  };
  requestAnimationFrame(run);
}
