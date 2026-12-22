import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";

// ふきだしの最小の幅。1 文字でも丸く収まり、空でも書き込める大きさを残す。
const BUBBLE_MIN_WIDTH = 48;
// 本文の左右の余白（px-3）。枠の内側に余白を取る。
export const BUBBLE_HORIZONTAL_SPACE = 24;
const HORIZONTAL_SPACE = BUBBLE_HORIZONTAL_SPACE;
// 本文の上の余白（pt-2）。
const TOP_SPACE = 8;

// 全角は文字の大きさ、半角は細めに見積もる。ふきだしの文字は太字なので、折り返しを起こさないよう
// 半角は広めにとる。本文は単語の途中でも折り返す（word-break: break-all）ので、1 文字ずつ数えてよい。
function charWidth(char: string, fontSize: number): number {
  return char.charCodeAt(0) < 0x2000 ? fontSize * 0.68 : fontSize;
}

export function textWidth(line: string, fontSize: number): number {
  let width = 0;
  for (const char of line) width += charWidth(char, fontSize);
  return width;
}

// 行頭に置けない文字（閉じ括弧・句読点）と、行末に置けない文字（開き括弧）。contracts/board.ts と同じ。
const NO_LINE_START = /[\p{Pe}\p{Pf}、。，．！？：；]/u;
const NO_LINE_END = /[\p{Ps}\p{Pi}]/u;

// 実際の折り返しと同じく、1 文字ずつ詰めて入りきらない文字から次の行にする。
// 入りきらない文字が行頭に置けない文字なら、ブラウザと同じく前の 1 文字ごと次の行へ送る。
function wrappedLineCount(
  line: string,
  fontSize: number,
  inner: number,
): number {
  const chars = [...line];
  let count = 1;
  let width = 0;
  let lineLength = 0;
  chars.forEach((char, index) => {
    const next = charWidth(char, fontSize);
    if (lineLength > 0 && width + next > inner) {
      count += 1;
      const previous = chars[index - 1] ?? "";
      const carry =
        lineLength > 1 &&
        (NO_LINE_START.test(char) || NO_LINE_END.test(previous));
      width = carry ? charWidth(previous, fontSize) : 0;
      lineLength = carry ? 1 : 0;
    }
    width += next;
    lineLength += 1;
  });
  return count;
}

// ふきだし型の付箋の見た目の大きさ。いちばん長い行に合わせて幅を決め、付箋の幅を超えない。
// 高さは盤面が付箋として確保する高さ（getNoteHeight）を超えないので、配置や重なりの判定は付箋のまま使える。
export function bubbleNoteSize(
  content: string,
  fontSize: number,
  {
    bottomSpace,
    extraRightSpace = 0,
  }: { bottomSpace: number; extraRightSpace?: number },
): { width: number; height: number } {
  const innerMax = NOTE_WIDTH - HORIZONTAL_SPACE;
  const lines = content.split("\n");
  const widest = Math.max(0, ...lines.map((line) => textWidth(line, fontSize)));
  const width = Math.min(
    NOTE_WIDTH,
    Math.max(
      BUBBLE_MIN_WIDTH,
      Math.ceil(Math.min(innerMax, widest + fontSize / 2) + HORIZONTAL_SPACE),
    ),
  );
  const inner = Math.max(fontSize, width - HORIZONTAL_SPACE - extraRightSpace);
  const lineCount = lines.reduce(
    (count, line) => count + wrappedLineCount(line, fontSize, inner),
    0,
  );
  const lineHeight = Math.ceil(fontSize * 1.5);
  const height = TOP_SPACE + lineCount * lineHeight + bottomSpace;
  return {
    width,
    height: Math.min(
      height,
      getNoteHeight(content, fontSize, { extraRightSpace }),
    ),
  };
}
