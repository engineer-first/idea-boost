import { useEffect, useRef } from "react";
import type { SharingState } from "@/contracts/room-protocol";
import { canWaitForSharingGuide } from "@/contracts/sharing-guide";

/**
 * 共有に入ったとき、自分の画面で進め方の案内が済むまで、1人目の時計を待たせる。
 * 待たせた番の revision を覚え、案内が済んだら 1 度だけ閉じたと知らせる。
 */
export function useSharingGuideWait({
  sharing,
  active,
  guideSettled,
  onChange,
}: {
  sharing: SharingState | null;
  /** 共有のステップにいて、つながっている間だけ知らせる。 */
  active: boolean;
  guideSettled: boolean;
  onChange?: (revision: string, reading: boolean) => void;
}): void {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const heldRevisionRef = useRef<string | null>(null);
  const revision =
    active && canWaitForSharingGuide(sharing) ? sharing.revision : null;
  useEffect(() => {
    if (revision === null) {
      heldRevisionRef.current = null;
      return;
    }
    if (!guideSettled) {
      if (heldRevisionRef.current === revision) return;
      heldRevisionRef.current = revision;
      onChangeRef.current?.(revision, true);
      return;
    }
    if (heldRevisionRef.current !== revision) return;
    heldRevisionRef.current = null;
    onChangeRef.current?.(revision, false);
  }, [revision, guideSettled]);
}
