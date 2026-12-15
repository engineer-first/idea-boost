import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "@/contracts/board";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  continuationStack,
  continuationStackBounds,
} from "./continuation-stack";

const origin = "11111111-1111-4111-8111-111111111111";
// サーバーが決めた札の列（左上が x = -260, y = 0、幅は付箋 1 枚）。
const continuation: RoomContinuation = {
  originRoomId: origin,
  cards: [
    { phase: 1, content: "準備が遅れる", x: -260, y: 0 },
    { phase: 2, content: "どうすれば早く始められるか", x: -260, y: 174 },
    { phase: 3, content: "前日に通知する", x: -260, y: 348 },
  ],
};
const columnRight = -260 + NOTE_WIDTH;

function withContents(contents: [string, string, string]): RoomContinuation {
  return {
    originRoomId: origin,
    cards: continuation.cards.map((card, index) => ({
      ...card,
      content: contents[index] ?? card.content,
    })),
  };
}

describe("continuationStack", () => {
  it("課題・問い・アイデアの順に重ね、アイデアをいちばん手前にほかの札より大きく置く", () => {
    const stack = continuationStack(continuation);
    expect(stack.map((card) => [card.phase, card.role])).toEqual([
      [1, "trail"],
      [2, "trail"],
      [3, "idea"],
    ]);
    const [issue, question, idea] = stack;
    if (!issue || !question || !idea) throw new Error("札がありません");
    expect(idea.width).toBeGreaterThan(issue.width);
    expect(idea.width).toBeGreaterThan(question.width);
    // 後ろの札ほど左上へずらし、重なりの向きをそろえる。
    expect(issue.x).toBeLessThan(question.x);
    expect(question.x).toBeLessThan(idea.x);
    expect(issue.y).toBeLessThan(question.y);
    expect(question.y).toBeLessThan(idea.y);
    // 主役は傾けない。
    expect(idea.tilt).toBe(0);
  });

  it("主役は決定の付箋として 1.1 倍に描くので、上へ広がるぶんも問いの本文に掛けない", () => {
    const gap = (stack: ReturnType<typeof continuationStack>, index: number) =>
      (stack[index + 1]?.y ?? 0) - (stack[index]?.y ?? 0);
    const short = continuationStack(continuation);
    const tall = continuationStack(
      withContents([
        "準備が遅れる",
        "どうすれば早く始められるか",
        "前日に通知する".repeat(10),
      ]),
    );
    const ideaHeight = (stack: ReturnType<typeof continuationStack>) =>
      stack.at(-1)?.height ?? 0;
    // 課題と問いはどちらも 1 行。問いの手前（主役）だけ、広がるぶんを余計に下げる。
    expect(gap(short, 1) - gap(short, 0)).toBeGreaterThanOrEqual(
      ideaHeight(short) * 0.05,
    );
    // 主役が高いほど広がるので、そのぶんも下げる。
    expect(ideaHeight(tall)).toBeGreaterThan(ideaHeight(short));
    expect(gap(tall, 1) - gap(tall, 0)).toBeGreaterThanOrEqual(
      ideaHeight(tall) * 0.05,
    );
  });

  it("課題と問いの本文は、手前の札に隠れない（本文が長いほど、手前の札を下げる）", () => {
    const short = continuationStack(continuation);
    const long = continuationStack(
      withContents([
        "準備が遅れる".repeat(10),
        "どうすれば早く始められるか",
        "前日に通知する",
      ]),
    );
    const gap = (stack: ReturnType<typeof continuationStack>, index: number) =>
      (stack[index + 1]?.y ?? 0) - (stack[index]?.y ?? 0);
    // 見出しと本文 1 行が読める高さは空ける。
    expect(gap(short, 0)).toBeGreaterThanOrEqual(56);
    expect(gap(short, 1)).toBeGreaterThanOrEqual(56);
    // 60 文字の課題は 4 行になるので、3 行ぶん以上さらに下げる。
    expect(gap(long, 0) - gap(short, 0)).toBeGreaterThanOrEqual(22 * 3);
    // 問いの本文は変わらないので、問いとアイデアの間は変えない。
    expect(gap(long, 1)).toBe(gap(short, 1));
    // 後ろの札は、手前の札の上端より下まで続く（紙が重なって見える）。
    for (const [index, card] of short.entries()) {
      const front = short[index + 1];
      if (front) expect(card.y + card.height).toBeGreaterThan(front.y);
    }
  });

  it("サーバーが決めた札の列の右端と上端にそろえ、右へはみ出さない（書いた付箋の置き場所に掛けない）", () => {
    const stack = continuationStack(continuation);
    for (const card of stack)
      expect(card.x + card.width).toBeLessThanOrEqual(columnRight);
    expect(stack.at(-1)).toMatchObject({ role: "idea" });
    expect((stack.at(-1)?.x ?? 0) + (stack.at(-1)?.width ?? 0)).toBe(
      columnRight,
    );
    expect(Math.min(...stack.map((card) => card.y))).toBe(0);
  });

  it("アイデアが長いほど、アイデアの札を縦に伸ばす", () => {
    const short = continuationStack(continuation).at(-1);
    const long = continuationStack(
      withContents([
        "準備が遅れる",
        "どうすれば早く始められるか",
        "前日に通知する".repeat(12),
      ]),
    ).at(-1);
    expect(long?.height).toBeGreaterThan(short?.height ?? 0);
    expect(long?.width).toBe(short?.width);
  });

  it("アイデアから始めた成果は、アイデアの札 1 枚だけを列の右上に置く", () => {
    const stack = continuationStack({
      originRoomId: origin,
      cards: [{ phase: 3, content: "前日に通知する", x: -260, y: 0 }],
    });
    expect(stack).toHaveLength(1);
    expect(stack[0]).toMatchObject({ phase: 3, role: "idea", y: 0, tilt: 0 });
    expect((stack[0]?.x ?? 0) + (stack[0]?.width ?? 0)).toBe(columnRight);
  });

  it("続きのルームでなければ（札が無ければ）何も置かない", () => {
    expect(continuationStack(null)).toEqual([]);
    expect(continuationStack({ originRoomId: origin, cards: [] })).toEqual([]);
    expect(continuationStackBounds(null)).toBeNull();
  });
});

describe("continuationStackBounds", () => {
  it("重ねた札をすべて囲む", () => {
    const stack = continuationStack(continuation);
    const bounds = continuationStackBounds(continuation);
    if (!bounds) throw new Error("範囲がありません");
    for (const card of stack) {
      expect(card.x).toBeGreaterThanOrEqual(bounds.x);
      expect(card.y).toBeGreaterThanOrEqual(bounds.y);
      expect(card.x + card.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(card.y + card.height).toBeLessThanOrEqual(
        bounds.y + bounds.height,
      );
    }
    expect(bounds.x + bounds.width).toBe(columnRight);
  });
});
