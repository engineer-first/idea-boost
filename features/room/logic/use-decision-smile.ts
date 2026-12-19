import { useEffect, useState } from "react";

export const DECISION_SMILE_MS = 2500;

/**
 * 決まった瞬間だけ true になる。決定は押して取り消すことが多いので、祝いの演出ではなく、
 * ひらめの目が少しにっこりする間だけに使う。
 * 入ったときに決まっていた決定・ステップを移って見えた決定では true にしない。
 */
export function useDecisionSmile({
  phaseKey,
  decidedNoteId,
}: {
  phaseKey: string;
  decidedNoteId: string | null;
}): boolean {
  const [seen, setSeen] = useState({ phaseKey, decidedNoteId });
  const [smiling, setSmiling] = useState(false);
  if (seen.phaseKey !== phaseKey || seen.decidedNoteId !== decidedNoteId) {
    setSeen({ phaseKey, decidedNoteId });
    setSmiling(seen.phaseKey === phaseKey && decidedNoteId !== null);
  }
  useEffect(() => {
    if (!smiling) return;
    const timeout = window.setTimeout(
      () => setSmiling(false),
      DECISION_SMILE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [smiling]);
  return smiling;
}
