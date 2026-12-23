import { useEffect, useState } from "react";

/** 使うときに読む部品のまとまり。読み終えていれば、待たずにその場で使える。 */
export type LazyModule<T> = {
  /** 読む。前に失敗していても、呼ぶたびに読み直す。 */
  load: () => Promise<T>;
  /** 読み終えた部品。まだなら null。 */
  loaded: () => T | null;
};

export function lazyModule<T>(load: () => Promise<T>): LazyModule<T> {
  let value: T | null = null;
  return {
    load: async () => {
      value ??= await load();
      return value;
    },
    loaded: () => value,
  };
}

/** 読めなかったときに、次に読み直すまでの時間。続けて失敗したら倍にし、上限で止める。 */
export const LAZY_MODULE_RETRY_MS = 2_000;
const LAZY_MODULE_RETRY_MAX_MS = 30_000;

/**
 * 部品を読み、読めるまで読み直し続ける。画面を離れたらやめる。
 * unavailable は、読めなかったか、stalledMs たっても届かないとき true。後から読めたら value が入る。
 */
export function useLazyModule<T extends object>(
  source: LazyModule<T>,
  stalledMs: number,
): { value: T | null; unavailable: boolean } {
  const [value, setValue] = useState<T | null>(() => source.loaded());
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (value) return;
    let left = false;
    let delay = LAZY_MODULE_RETRY_MS;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const stalled = setTimeout(() => setUnavailable(true), stalledMs);
    const attempt = () => {
      source.load().then(
        (next) => {
          if (left) return;
          setUnavailable(false);
          setValue(next);
        },
        () => {
          if (left) return;
          setUnavailable(true);
          retry = setTimeout(attempt, delay);
          delay = Math.min(delay * 2, LAZY_MODULE_RETRY_MAX_MS);
        },
      );
    };
    attempt();
    return () => {
      left = true;
      clearTimeout(stalled);
      clearTimeout(retry);
    };
  }, [source, value, stalledMs]);
  return { value, unavailable };
}
