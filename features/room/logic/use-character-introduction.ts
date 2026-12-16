import { useEffect, useState } from "react";

// キャラ（ひらめ）が名乗るのは、この端末で初めての開始待ちの 1 回だけ。ほかの場面では名前を出さない。
// 記録は本人の端末だけの便利さなので localStorage に置き、使えないときは毎回名乗る側に倒さず名乗らない。
export const CHARACTER_INTRODUCED_STORAGE_KEY = "character-introduced";

function readIntroduced(): boolean | null {
  try {
    return (
      window.localStorage.getItem(CHARACTER_INTRODUCED_STORAGE_KEY) === "1"
    );
  } catch {
    return null;
  }
}

export function useCharacterIntroduction(): boolean {
  // サーバー描画と最初の描画では出さず、端末の記録を読んでから決める。決めた後はこの画面の間は変えない。
  const [state, setState] = useState<"unknown" | "show" | "seen">("unknown");
  useEffect(() => {
    if (state !== "unknown") return;
    setState(readIntroduced() === false ? "show" : "seen");
  }, [state]);
  // 名乗ったことは、読むのとは別に記録する（開発時に読む処理が 2 回走っても、名乗る前に記録済みと読まない）。
  useEffect(() => {
    if (state !== "show") return;
    try {
      window.localStorage.setItem(CHARACTER_INTRODUCED_STORAGE_KEY, "1");
    } catch {
      // 記録できなくても、この画面の間は名乗ったままにする。
    }
  }, [state]);
  return state === "show";
}
