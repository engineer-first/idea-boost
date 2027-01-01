import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";

type ComposerNoteScroll = {
  targetTop: number;
  waitingNotes: Set<HTMLElement>;
  cancel: () => void;
};

type ComposerNoteMotion = {
  scroll: ComposerNoteScroll | null;
  animations: Set<Animation>;
};

function playComposerNoteEntrance(
  note: HTMLElement,
  x: number,
  y: number,
  animations?: Set<Animation>,
) {
  // 実カードを移動させ、最後は一覧上の位置に戻す。
  const animation = note.animate?.(
    [
      { transform: `translate(${x}px, ${y}px)`, opacity: 0.35 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 250, easing: "ease-out" },
  );
  if (animation && animations) {
    animations.add(animation);
    const forgetAnimation = () => {
      animations.delete(animation);
    };
    animation.onfinish = forgetAnimation;
    animation.oncancel = forgetAnimation;
  }
  return animation;
}

function revealComposerNoteWhileScrolling(
  note: HTMLElement,
  composer: HTMLTextAreaElement,
  scrollContainer: HTMLElement,
  targetTop: number,
  motion: ComposerNoteMotion,
) {
  const active = motion.scroll;
  const waitingNotes = active?.waitingNotes ?? new Set<HTMLElement>();
  waitingNotes.add(note);
  if (active?.targetTop === targetTop) return;
  active?.cancel();

  const startTop = scrollContainer.scrollTop;
  const scrollDistance = targetTop - startTop;
  const animatingNotes = new Map<HTMLElement, Animation>();
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let frame: number;
  let startedAt: number | undefined;
  const finish = () => {
    listeners.abort();
    for (const card of animatingNotes.keys()) {
      card.style.removeProperty("translate");
    }
    motion.scroll = null;
  };
  const cancel = () => {
    cancelAnimationFrame(frame);
    for (const animation of animatingNotes.values()) {
      if (motion.animations.delete(animation)) animation.cancel();
    }
    finish();
  };
  const animateVisibleNotes = () => {
    const clipTop =
      scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop;
    const clipBottom = clipTop + scrollContainer.clientHeight;
    const scrollOffset = scrollContainer.scrollTop - targetTop;
    const translate = `0px ${scrollOffset}px`;
    // 一覧が動いている間も、付箋の着地点はスクロール後の位置に保つ。
    for (const card of animatingNotes.keys()) card.style.translate = translate;
    for (const waitingNote of waitingNotes) {
      if (!scrollContainer.contains(waitingNote)) {
        waitingNotes.delete(waitingNote);
        continue;
      }
      const bounds = waitingNote.getBoundingClientRect();
      if (bounds.top >= clipBottom || bounds.bottom <= clipTop) continue;
      const origin = composer.getBoundingClientRect();
      waitingNote.style.translate = translate;
      const animation = playComposerNoteEntrance(
        waitingNote,
        origin.left - bounds.left,
        origin.bottom - bounds.top - scrollOffset,
        motion.animations,
      );
      if (animation) {
        animatingNotes.set(waitingNote, animation);
      } else {
        waitingNote.style.removeProperty("translate");
      }
      waitingNotes.delete(waitingNote);
    }
  };
  const scrollFrame = (now: number) => {
    startedAt ??= now;
    const progress = Math.min((now - startedAt) / 200, 1);
    const easedProgress = progress * progress * (3 - 2 * progress);
    // 一覧と付箋の位置を同じフレームで更新して、着地点を固定する。
    scrollContainer.scrollTo({
      top: startTop + scrollDistance * easedProgress,
      behavior: "instant",
    });
    animateVisibleNotes();
    if (progress === 1) finish();
    else frame = requestAnimationFrame(scrollFrame);
  };

  motion.scroll = { targetTop, waitingNotes, cancel };
  scrollContainer.addEventListener("pointerdown", cancel, options);
  scrollContainer.addEventListener("wheel", cancel, {
    ...options,
    passive: true,
  });
  frame = requestAnimationFrame(scrollFrame);
}

function animateNoteFromComposer(
  note: HTMLElement,
  composer: HTMLTextAreaElement,
  scrollContainer: HTMLElement,
  motion?: ComposerNoteMotion,
) {
  if (scrollContainer.clientHeight === 0) return;

  const listViewportTop =
    scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop;
  const bounds = note.getBoundingClientRect();
  const lastFullyVisibleTop =
    listViewportTop + scrollContainer.clientHeight - bounds.height;
  const visibleNoteTop = Math.max(
    listViewportTop,
    Math.min(bounds.top, lastFullyVisibleTop),
  );
  const scrollTop = scrollContainer.scrollTop;
  const targetTop = Math.max(
    0,
    Math.min(
      scrollContainer.scrollHeight - scrollContainer.clientHeight,
      scrollTop + bounds.top - visibleNoteTop,
    ),
  );
  const reduceMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  if (Math.abs(targetTop - scrollTop) >= 1) {
    if (motion && !reduceMotion) {
      revealComposerNoteWhileScrolling(
        note,
        composer,
        scrollContainer,
        targetTop,
        motion,
      );
      return;
    }
    scrollContainer.scrollTop = targetTop;
  }
  if (reduceMotion) return;

  const origin = composer.getBoundingClientRect();
  const destination = note.getBoundingClientRect();
  playComposerNoteEntrance(
    note,
    origin.left - destination.left,
    origin.bottom - destination.top,
    motion?.animations,
  );
}

/**
 * 入力欄で書いた付箋が、欄から一覧の自分の場所へ移る動き。返り値に付箋の id を渡すと動かす。
 * 入力欄にフォーカスが無ければ動かさない。
 */
export function useComposerNoteEntrance({
  composerRef,
  scrollContainerRef,
  listRef,
  listCollapsed,
}: {
  composerRef: RefObject<HTMLTextAreaElement | null>;
  scrollContainerRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
  /** 一覧を畳んでいる間か。見える所まで一覧も滑らかに送り、開いたら途中の動きを止める。 */
  listCollapsed: boolean;
}): (noteId: string) => void {
  const motionRef = useRef<ComposerNoteMotion>({
    scroll: null,
    animations: new Set(),
  });
  useLayoutEffect(() => {
    if (!listCollapsed) return;
    const motion = motionRef.current;
    return () => {
      motion.scroll?.cancel();
      // 一覧のスクロールより後に終わる付箋の移動も止める。
      for (const animation of motion.animations) animation.cancel();
      motion.animations.clear();
    };
  }, [listCollapsed]);

  return useCallback(
    (noteId) => {
      const composer = composerRef.current;
      const scrollContainer = scrollContainerRef.current;
      if (composer && scrollContainer && document.activeElement === composer) {
        const card = Array.from(
          listRef.current?.querySelectorAll<HTMLElement>(
            '[data-testid="note-card"]',
          ) ?? [],
        ).find((element) => element.dataset.noteId === noteId);
        if (card) {
          animateNoteFromComposer(
            card,
            composer,
            scrollContainer,
            listCollapsed ? motionRef.current : undefined,
          );
        }
      }
    },
    [listCollapsed, composerRef, listRef, scrollContainerRef],
  );
}
