import { NOTE_HEIGHT } from "@/contracts/board";

type Placed = { content: string; x: number; y: number };

// フリーボードの付箋を、読む順（上の段から、同じ段は左から）に 1 枚 1 行で並べた文字にする。
// 高さの半分より近い付箋は同じ段とみなす。誰が書いたかは出さない。
export function formatFreeBoardText(notes: readonly Placed[]): string {
  const sorted = notes
    .filter((note) => note.content.trim() !== "")
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Placed[][] = [];
  for (const note of sorted) {
    const row = rows.at(-1);
    if (row && note.y - row[0].y < NOTE_HEIGHT / 2) row.push(note);
    else rows.push([note]);
  }
  return rows
    .flatMap((row) => [...row].sort((a, b) => a.x - b.x))
    .map((note) => `- ${note.content.trim().split("\n").join("\n  ")}`)
    .join("\n");
}
