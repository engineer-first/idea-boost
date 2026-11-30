import { useState } from "react";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const identity = <T>(value: T) => value;

/**
 * カードの書きかけ。保存済みの値が変わっても、手元で書き換えていなければ取り込み、
 * 書きかけがあれば残して stale にする（ほかの人の保存で入力を消さない）。
 */
export function useFollowThroughDraft<T>(
  saved: T,
  initial: (value: T) => T = identity,
) {
  const [state, setState] = useState(() => ({
    base: saved,
    draft: initial(saved),
    stale: false,
  }));
  if (!same(state.base, saved)) {
    const untouched =
      same(state.draft, initial(state.base)) ||
      same(state.draft, initial(saved));
    setState(
      untouched
        ? { base: saved, draft: initial(saved), stale: false }
        : { base: saved, draft: state.draft, stale: true },
    );
  }
  return {
    draft: state.draft,
    dirty: !same(state.draft, initial(saved)),
    // 書きかけを最新と同じ内容に戻したら、重なりの知らせは要らない。
    stale: state.stale && !same(state.draft, initial(saved)),
    setDraft: (draft: T) => setState((current) => ({ ...current, draft })),
    reset: () => setState({ base: saved, draft: initial(saved), stale: false }),
  };
}
