// 触れる画面案の選んだ部品を、本人の AI が直した形から、部品 1 つずつの操作を作って当てる（ADR 0075）。
// 頼んでから答えが届くまでに人が書いた文と、だれかが今書いている文は変えない。
import type { TouchPage, TouchPart } from "../../contracts/touch-screen";
import {
  applyTouchOps,
  readTouchText,
  type TouchOp,
  touchOpBlocked,
  touchTextKeys,
} from "../../contracts/touch-screen-ops";

const freshId = () => `a${crypto.randomUUID().slice(0, 8)}`;
const textIn = (part: TouchPart, key: string) =>
  readTouchText([{ id: "", title: "", parts: [part] }], key);
type Item =
  | Extract<TouchPart, { kind: "choice" }>["options"][number]
  | Extract<TouchPart, { kind: "list" }>["rows"][number];
const itemsOf = (part: TouchPart): Item[] | null =>
  part.kind === "choice"
    ? part.options
    : part.kind === "list"
      ? part.rows
      : null;

const nameOf = (item: Item) =>
  "text" in item ? item.text : "title" in item ? item.title : "";

/**
 * AI は選択肢と行を id なしの並びで返すので、受け取った時点の物と名前で見分ける。
 * 名前が同じ物を先に組にし（並びの順が入れ替わらない、いちばん長い組）、残りはその間どうしを上から組にする。
 * 返すのは、AI の並びそれぞれの元の id（足した物は null）。
 */
function matchItems(before: Item[], after: Item[]): (string | null)[] {
  const same = (i: number, j: number) => {
    const [a, b] = [before[i], after[j]];
    return a !== undefined && b !== undefined && nameOf(a) === nameOf(b);
  };
  // length[i][j]：i 番目からと j 番目からで組にできる数。
  const length = Array.from({ length: before.length + 1 }, () =>
    new Array<number>(after.length + 1).fill(0),
  );
  const at = (i: number, j: number) => length[i]?.[j] ?? 0;
  for (let i = before.length - 1; i >= 0; i -= 1)
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const row = length[i];
      if (row)
        row[j] = same(i, j)
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
    }
  const ids = after.map((): string | null => null);
  let [i, j] = [0, 0];
  while (i < before.length && j < after.length) {
    // 次に名前が揃う所まで、間の物を上から組にする。
    let [nextI, nextJ] = [i, j];
    while (nextI < before.length && nextJ < after.length && !same(nextI, nextJ))
      if (at(nextI + 1, nextJ) >= at(nextI, nextJ + 1)) nextI += 1;
      else nextJ += 1;
    const found = nextI < before.length && nextJ < after.length;
    if (!found) [nextI, nextJ] = [before.length, after.length];
    for (let k = 0; i + k < nextI && j + k < nextJ; k += 1)
      ids[j + k] = before[i + k]?.id ?? null;
    if (found) ids[nextJ] = before[nextI]?.id ?? null;
    [i, j] = [nextI + 1, nextJ + 1];
  }
  return ids;
}

/** AI の形に、受け取った時点の id を付け直す。増えた分は新しい id。 */
function withBaseIds(base: TouchPart, next: TouchPart): TouchPart {
  const ids = matchItems(itemsOf(base) ?? [], itemsOf(next) ?? []);
  const named = <T extends Item>(items: T[]) =>
    items.map((item, index) => ({ ...item, id: ids[index] ?? freshId() }));
  if (next.kind === "choice") return { ...next, options: named(next.options) };
  if (next.kind === "list") return { ...next, rows: named(next.rows) };
  return next;
}

/**
 * base は AI が受け取った時点の部品、next は AI が直した同じ部品、add はその下に足す部品。
 * 当てられない操作は 1 つずつ飛ばす。undo は当てた分だけを取り消す操作。
 */
export function applyAiEdit(
  pages: readonly TouchPage[],
  base: TouchPart,
  next: TouchPart | null,
  add: readonly TouchPart[],
  writing: readonly string[],
): { pages: TouchPage[]; undo: TouchOp[] } {
  let now = [...pages];
  const undo: TouchOp[] = [];
  const run = (op: TouchOp) => {
    const result = touchOpBlocked(op, writing)
      ? null
      : applyTouchOps(now, [op]);
    if (!result) return;
    now = result.pages;
    undo.unshift(...result.undo);
  };
  if (next && next.kind === base.kind) {
    const part = withBaseIds(base, next);
    for (const key of touchTextKeys(part)) {
      const was = textIn(base, key);
      const text = textIn(part, key);
      if (was !== null && text !== null && text !== was)
        run({ op: "set", key, text, was });
    }
    const items = itemsOf(part) ?? [];
    const before = itemsOf(base) ?? [];
    const has = (list: Item[], id: string) =>
      list.some((item) => item.id === id);
    for (const item of before) {
      if (has(items, item.id)) continue;
      // 人がその間に直した選択肢・行は、AI が減らしても残す。
      const keys = touchTextKeys(base).filter((key) =>
        key.startsWith(`${base.id}.${item.id}`),
      );
      if (keys.every((key) => readTouchText(now, key) === textIn(base, key)))
        run({ op: "remove-item", partId: base.id, itemId: item.id });
    }
    items.forEach((item, position) => {
      if (has(before, item.id)) return;
      const current = now
        .flatMap((page) => page.parts)
        .find((candidate) => candidate.id === base.id);
      const list = (current && itemsOf(current)) ?? [];
      // AI の並びで手前にある物のうち、今も残っているいちばん近い物の後ろ。
      const ahead = items
        .slice(0, position)
        .findLast((candidate) => has(list, candidate.id));
      const index = ahead
        ? list.findIndex((candidate) => candidate.id === ahead.id) + 1
        : 0;
      run({ op: "add-item", partId: base.id, index, item });
    });
  }
  // 足す部品の id は、今の画面の物と重ならないよう付け直す。
  const ids = new Map(add.map((part) => [part.id, freshId()]));
  add.forEach((part, offset) => {
    const page = now.find((item) =>
      item.parts.some(({ id }) => id === base.id),
    );
    if (!page) return;
    const id = ids.get(part.id) ?? freshId();
    const goTo = (target: string | null) =>
      target && now.some((item) => item.id === target) ? target : null;
    const placed: TouchPart =
      part.kind === "picked"
        ? { ...part, id, of: part.of ? (ids.get(part.of) ?? part.of) : null }
        : part.kind === "action" || part.kind === "list"
          ? { ...part, id, goTo: goTo(part.goTo) }
          : { ...part, id };
    run({
      op: "insert",
      pageId: page.id,
      index: page.parts.findIndex((item) => item.id === base.id) + 1 + offset,
      part: placed,
    });
  });
  return { pages: now, undo };
}
