import { useEffect, useRef, useState } from "react";
import {
  isPersonalWritingStep,
  isSharingStep,
  type RoomPhase,
} from "@/contracts/phase";

/** 書くステップから、そのまま同じフェーズの共有へ移るか。マイ付箋の置き場が動く。 */
export function isPrivateNotesHandoff(from: RoomPhase, to: RoomPhase): boolean {
  return (
    from.kind === "step" &&
    to.kind === "step" &&
    from.phase === to.phase &&
    isPersonalWritingStep(from) &&
    isSharingStep(to)
  );
}

/** 共有へ移るとき、マイ付箋の置き場が動き終わるのを待つ。 */
export function usePrivateNotesHandoff(): {
  pending: boolean;
  begin: () => void;
} {
  const [pending, setPending] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const begin = () => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (
      typeof document === "undefined" ||
      typeof document.startViewTransition !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setPending(false);
      return;
    }

    setPending(true);
    let timeoutId: number | undefined;
    const finish = (): void => {
      cleanup();
      setPending(false);
    };
    const onAnimationEnd = (event: AnimationEvent): void => {
      if (event.pseudoElement === "::view-transition-group(private-notes-area)")
        finish();
    };
    const cleanup = (): void => {
      document.removeEventListener("animationend", onAnimationEnd, true);
      document.removeEventListener("animationcancel", onAnimationEnd, true);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (cleanupRef.current === cleanup) cleanupRef.current = null;
    };
    document.addEventListener("animationend", onAnimationEnd, true);
    document.addEventListener("animationcancel", onAnimationEnd, true);
    timeoutId = window.setTimeout(finish, 1000);
    cleanupRef.current = cleanup;
  };
  useEffect(() => () => cleanupRef.current?.(), []);
  return { pending, begin };
}
