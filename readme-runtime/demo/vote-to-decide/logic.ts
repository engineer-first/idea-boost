/* eslint-disable */
// @ts-nocheck
// AssemblyScript, not TypeScript: the build command in readme-runtime.json compiles it to logic.wasm.
// The two lines above keep the project's own type check and linter off this file.
//
// README の先頭カード「投票シールが集まり、1枚に決まる」の進行。状態は時刻 s（0..22）だけ。
// ルームと同じく、投票中に見えるのは自分が貼ったシールだけで、みんなの票は結果で出る。
//   s 2..5   : 自分の持ち票（イチオシ！1票・需要ありそう3票）を1枚ずつ貼る（順は A,B,A,C）
//   s 10..14 : 結果を表示する（付箋の下端に、チーム全員の票の集計）
//   s 15..22 : 一番集まった付箋 A に「決定」のはんこ
// 22 ステップで最後の状態（決定）に着き、0 からやり直す。動きを減らす設定の閲覧者には、
// 最後の状態（決定）が止まって見える。
// 各 view は付箋1枚の見た目の番号で、0..k は自分が貼った枚数、k+1 は結果、k+2 は決定。
// 付箋ごとに別の view にして、付箋どうしの見た目の組み合わせが掛け算で増えないようにする。

const LAST: i32 = 22;
const RESULT_AT: i32 = 10;
const DECIDED_AT: i32 = 15;

export function step(s: i32): i32 {
  return s >= 0 && s < LAST ? s + 1 : 0;
}

// 貼り終えた自分のシールの枚数（0..4）
function placed(s: i32): i32 {
  return s < 1 ? 0 : s > 5 ? 4 : s - 1;
}

function b(c: bool): i32 {
  return c ? 1 : 0;
}

export function view_a(s: i32): i32 {
  const p = placed(s);
  return s >= DECIDED_AT ? 4 : s >= RESULT_AT ? 3 : b(p > 0) + b(p > 2);
}

export function view_b(s: i32): i32 {
  const p = placed(s);
  return s >= RESULT_AT ? 2 : b(p > 1);
}

export function view_c(s: i32): i32 {
  const p = placed(s);
  return s >= RESULT_AT ? 2 : b(p > 3);
}
