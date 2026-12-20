import { describe, expect, it } from "vitest";
import {
  SHARING_REACTION_KINDS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import {
  addSharingReaction,
  SHARING_REACTION_LAYOUTS,
  type SharingReactionItem,
  type SharingReactionLayout,
  sharingReactionScale,
} from "./sharing-reaction-crowd";

const { wide, phone } = SHARING_REACTION_LAYOUTS;

let sequence = 0;
function receive(
  items: SharingReactionItem[],
  now: number,
  {
    kind = "clap",
    count,
    recent,
    id = `event-${++sequence}`,
    layout = wide,
  }: {
    kind?: SharingReactionKind;
    count?: number;
    recent?: number;
    id?: string;
    layout?: SharingReactionLayout;
  } = {},
) {
  return addSharingReaction(
    items,
    { type: "reaction:received", id, kind, count, recent, phaseRevision: 1 },
    now,
    layout,
  );
}

const totalWeight = (items: SharingReactionItem[]) =>
  items.reduce((sum, { weight }) => sum + weight, 0);

describe("リアクションの並べ方", () => {
  it("同時に届いた同じ種類を合わせず、1つずつ別の列に出す", () => {
    let items = receive([], 0);
    items = receive(items, 0);
    items = receive(items, 100);
    expect(items).toHaveLength(3);
    expect(items.map(({ weight }) => weight)).toEqual([1, 1, 1]);
    expect(new Set(items.map(({ lane }) => lane)).size).toBe(3);
  });

  it("連打した回数だけ数を増やし、少しずつずらして出す", () => {
    const items = receive([], 1_000, { count: 4 });
    expect(items.map(({ weight }) => weight)).toEqual([1, 1, 1, 1]);
    const delays = items.map(({ delay }) => delay);
    expect(delays[0]).toBe(0);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(4);
    for (const { delay, expiresAt } of items)
      expect(expiresAt).toBe(1_000 + delay + 3_000);
  });

  it("連打した分の読み上げは、届いた1通につき1度だけにする", () => {
    const items = receive([], 0, { count: 4 });
    expect(items.map(({ announced }) => announced)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("混んできたら数を増やさず、押した回数を大きさで出す", () => {
    let items = receive([], 0, { count: 6 });
    items = receive(items, 300, { count: 6 });
    expect(items).toHaveLength(12);
    items = receive(items, 600, { count: 6 });
    expect(items).toHaveLength(13);
    expect(items.at(-1)?.weight).toBe(6);
  });

  it.each([
    ["広い画面", wide, 18],
    ["スマホ", phone, 10],
  ] as const)(
    "%sでは、大人数の連打でも上限の数で止め、超えた分は同じ種類を大きくする",
    (_, layout, limit) => {
      let items: SharingReactionItem[] = [];
      for (let n = 0; n < 40; n++)
        items = receive(items, n, { count: 6, recent: 3, layout });
      expect(items).toHaveLength(limit);
      expect(totalWeight(items)).toBe(240);
      const weights = items.map(({ weight }) => weight);
      // 1つだけが育ち続けず、ならして大きくなる。
      expect(Math.min(...weights)).toBeGreaterThan(5);
      expect(new Set(items.map(({ lane, row }) => `${lane}-${row}`)).size).toBe(
        limit,
      );
    },
  );

  it("上限まで埋まっていても、まだ出ていない種類は古いものと入れ替えて出す", () => {
    let items: SharingReactionItem[] = [];
    for (let n = 0; n < 20; n++) items = receive(items, n);
    const oldest = items[0].id;
    items = receive(items, 100, { kind: "question" });
    expect(items).toHaveLength(18);
    expect(items.at(-1)?.kind).toBe("question");
    expect(items.map(({ id }) => id)).not.toContain(oldest);
  });

  it.each([
    ["広い画面", wide, 18],
    ["スマホ", phone, 10],
  ] as const)(
    "%sで1人の連打が枠を埋めていても、ほかの人の反応は新しい絵で出す",
    (_, layout, limit) => {
      let items: SharingReactionItem[] = [];
      for (let n = 0; n < 20; n++)
        items = receive(items, n, {
          count: 6,
          recent: n === 0 ? undefined : 3,
          layout,
        });
      expect(items).toHaveLength(limit);
      // 同じ種類でも、連打した人の絵が大きくなるだけにしない。
      for (const kind of ["clap", "question"] as const) {
        const known = new Set(items.map(({ id }) => id));
        items = receive(items, 100, { kind, layout });
        const added = items.filter(({ id }) => !known.has(id));
        expect(added).toMatchObject([{ kind, weight: 1, extra: false }]);
        expect(items).toHaveLength(limit);
      }
      // 連打の続きは、ほかの人の絵と入れ替わらない。
      const ids = items.map(({ id }) => id);
      items = receive(items, 200, { count: 6, recent: 3, layout });
      expect(items.map(({ id }) => id)).toEqual(ids);
    },
  );

  it("消えた分の場所は、次に届いたものが使う", () => {
    let items = receive([], 0, { count: 6 });
    items = receive(items, 4_000);
    expect(items).toHaveLength(1);
  });

  it("同じ配信を重ねて数えない。大きさへ足した分も同じ", () => {
    let items = receive([], 0, { id: "same", count: 3 });
    expect(receive(items, 10, { id: "same", count: 3 })).toBe(items);
    for (let n = 0; n < 20; n++) items = receive(items, 20);
    items = receive(items, 30, { id: "grown" });
    expect(receive(items, 40, { id: "grown" })).toBe(items);
  });

  it("全種類が混ざっても、届いた種類をそのまま保つ", () => {
    const items = SHARING_REACTION_KINDS.reduce(
      (current, kind) => receive(current, 0, { kind }),
      [] as SharingReactionItem[],
    );
    expect(items.map(({ kind }) => kind)).toEqual([...SHARING_REACTION_KINDS]);
  });

  it("回数が多いほど大きくし、1.6倍で止める", () => {
    expect(sharingReactionScale(1)).toBe(1);
    expect(sharingReactionScale(8)).toBeGreaterThan(sharingReactionScale(3));
    expect(sharingReactionScale(10_000)).toBeLessThanOrEqual(1.6);
  });
});
