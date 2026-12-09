// ペンの線の点の並び（盤面の座標、[x0, y0, x1, y1, ...]）を SVG の道筋にする。
// 速く描くと点の間が開き、点を直線でつなぐと丸が多角形になる。隣り合う点の中点どうしを、
// 間の点を曲げる点にした曲線でつなぎ、つなぎ目で向きが急に変わらないようにする。
// 描いている途中も、描き終えた線も、ほかの人の画面の線も同じ点から同じ道筋を作るので、
// 離した瞬間に形が変わらない。点を足しても前の曲線は変わらない（最後の点まで届く直線だけが伸びる）。
export function strokePath(points: readonly number[]): string {
  const count = Math.floor(points.length / 2);
  if (count < 3) {
    let path = `M${points[0]} ${points[1]}`;
    if (count === 2) path += `L${points[2]} ${points[3]}`;
    return path;
  }
  const mid = (i: number) =>
    `${round((points[i] + points[i + 2]) / 2)} ${round((points[i + 1] + points[i + 3]) / 2)}`;
  let path = `M${points[0]} ${points[1]}L${mid(0)}`;
  for (let i = 2; i + 3 < points.length; i += 2)
    path += `Q${points[i]} ${points[i + 1]} ${mid(i)}`;
  const last = (count - 1) * 2;
  return `${path}L${points[last]} ${points[last + 1]}`;
}

// 道筋の文字を短くする。盤面の 0.01 より細かい位置は見えない。
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
