import { useEffect, useState } from "react";

// 「AI でグループ分け」が中央寄りに大きく出て下へ収まる動きは、この端末で初めて整理に入った 1 回だけ。
// 下中央のままだと初めての人は気づかず、手で並べ始めてしまうため。
// 記録は本人の端末だけの便利さなので localStorage に置き、使えないときは動かさない。
export const AUTO_GROUP_INTRODUCED_STORAGE_KEY = "auto-group-introduced";

// 動きの長さ。auto-group-entrance.module.css の時間と揃える。
export const AUTO_GROUP_ENTRANCE_MS = 1800;

function readIntroduced(): boolean {
  try {
    return (
      window.localStorage.getItem(AUTO_GROUP_INTRODUCED_STORAGE_KEY) === "1"
    );
  } catch {
    return true;
  }
}

/**
 * shownKey は、ボタンが見えるようになったステップのキー（進め方の案内が覆っている間は null）。
 * ready はボタンの説明を出し始めてよいか、entering はこのステップで登場の動きを見せるか。
 */
export function useAutoGroupEntrance(shownKey: string | null): {
  ready: boolean;
  entering: boolean;
} {
  const [first, setFirst] = useState<{ key: string; play: boolean } | null>(
    null,
  );
  useEffect(() => {
    if (first !== null || shownKey === null) return;
    setFirst({ key: shownKey, play: !readIntroduced() });
  }, [first, shownKey]);
  // 見せたことは、読むのとは別に記録する（開発時に読む処理が 2 回走っても、見せる前に記録済みと読まない）。
  useEffect(() => {
    if (!first?.play) return;
    try {
      window.localStorage.setItem(AUTO_GROUP_INTRODUCED_STORAGE_KEY, "1");
    } catch {
      // 記録できなくても、この画面の間は 1 回だけにする。
    }
  }, [first]);
  return {
    ready: first !== null && shownKey !== null,
    entering: first?.play === true && first.key === shownKey,
  };
}
