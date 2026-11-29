/* eslint-disable */
// @ts-nocheck
// AssemblyScript, not TypeScript: the build command in readme-runtime.json compiles it to logic.wasm.
// The two lines above keep the project's own type check and linter off this file.
//
// README の先頭カード「投票シールが集まり、1枚に決まる」の進行。状態は時刻 s（0..24）だけ。
//   s 2..9   : 8枚のシールを1枚ずつ貼る（貼る順は A,B,A,C,A,C,B,A）
//   s 13..16 : 結果を表示する（付箋の下端に集計）
//   s 17..24 : 一番集まった付箋 A に「決定」のはんこ
// 24 ステップで最後の状態（決定）に着き、0 からやり直す。動きを減らす設定の閲覧者には、
// 最後の状態（決定）が止まって見える。
// 各 view は付箋1枚の見た目の番号で、0..k は投票中に貼られた枚数、k+1 は結果、k+2 は決定。
// 付箋ごとに別の view にして、付箋どうしの見た目の組み合わせが掛け算で増えないようにする。

const LAST: i32 = 24;
const RESULT_AT: i32 = 13;
const DECIDED_AT: i32 = 17;

export function step(s: i32): i32 {
  return s >= 0 && s < LAST ? s + 1 : 0;
}

// 貼り終えたシールの枚数（0..8）
function placed(s: i32): i32 {
  return s < 1 ? 0 : s > 9 ? 8 : s - 1;
}

function b(c: bool): i32 {
  return c ? 1 : 0;
}

export function view_a(s: i32): i32 {
  const p = placed(s);
  return s >= DECIDED_AT
    ? 6
    : s >= RESULT_AT
      ? 5
      : b(p > 0) + b(p > 2) + b(p > 4) + b(p > 7);
}

export function view_b(s: i32): i32 {
  const p = placed(s);
  return s >= RESULT_AT ? 3 : b(p > 1) + b(p > 6);
}

export function view_c(s: i32): i32 {
  const p = placed(s);
  return s >= RESULT_AT ? 3 : b(p > 3) + b(p > 5);
}
