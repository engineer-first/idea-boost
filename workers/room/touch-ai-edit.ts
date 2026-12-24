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

/** 続けて並ぶ、対応する範囲。named は名前が同じ 1 組。 */
type Span = { before: Item[]; after: Item[]; named: boolean };

/**
 * AI は選択肢と行を id なしの並びで返すので、受け取った時点の物と名前で見分ける。
 * 並びの順のまま名前が同じ物をいちばん多く組にし（説明まで同じ物を優先）、間に残った物は範囲のまま返す。
 */
function alignItems(before: Item[], after: Item[]): Span[] {
  const score = (i: number, j: number) => {
    const [a, b] = [before[i], after[j]];
    if (!a || !b || nameOf(a) !== nameOf(b)) return 0;
    return "note" in a && "note" in b && a.note !== b.note ? 2 : 3;
  };
  const best = Array.from({ length: before.length + 1 }, () =>
    new Array<number>(after.length + 1).fill(0),
  );
  const at = (i: number, j: number) => best[i]?.[j] ?? 0;
  const paired = (i: number, j: number) =>
    score(i, j) > 0 ? score(i, j) + at(i + 1, j + 1) : 0;
  for (let i = before.length - 1; i >= 0; i -= 1)
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const row = best[i];
      if (row) row[j] = Math.max(paired(i, j), at(i + 1, j), at(i, j + 1));
    }
  const spans: Span[] = [];
  let gap: Span = { before: [], after: [], named: false };
  const close = () => {
    if (gap.before.length + gap.after.length > 0) spans.push(gap);
    gap = { before: [], after: [], named: false };
  };
  let [i, j] = [0, 0];
  while (i < before.length || j < after.length) {
    const [a, b] = [before[i], after[j]];
    if (a && b && paired(i, j) > 0 && paired(i, j) === at(i, j)) {
      close();
      spans.push({ before: [a], after: [b], named: true });
      [i, j] = [i + 1, j + 1];
    } else if (a && (!b || at(i + 1, j) >= at(i, j + 1))) {
      gap.before.push(a);
      i += 1;
    } else if (b) {
      gap.after.push(b);
      j += 1;
    }
  }
  close();
  return spans;
}

/**
 * AI の並びに、受け取った時点の id を付け直す。増えた分は新しい id。
 * 数も言葉も変わった範囲は、どれがどれの言い換えか分からない。人がその中を触っていたら、その範囲は元のままにする。
 */
function planItems(
  base: TouchPart,
  next: TouchPart,
  touched: (item: Item) => boolean,
): { items: Item[]; removed: Item[] } {
  const known = itemsOf(base) ?? [];
  const items: Item[] = [];
  const removed: Item[] = [];
  for (const { before, after, named } of alignItems(
    known,
    itemsOf(next) ?? [],
  )) {
    // 組にならなかった物に元の名前があれば、並べ替えと言い換えが重なっている。
    const unclear =
      before.length > 0 &&
      after.length > 0 &&
      !named &&
      (before.length !== after.length ||
        after.some((item) =>
          known.some((old) => nameOf(old) === nameOf(item)),
        ));
    if (unclear && known.some(touched)) {
      items.push(...before);
      continue;
    }
    after.forEach((item, index) => {
      items.push({ ...item, id: before[index]?.id ?? freshId() });
    });
    removed.push(...before.slice(after.length));
  }
  return { items, removed };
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
    if (!result) return false;
    now = result.pages;
    undo.unshift(...result.undo);
    return true;
  };
  if (next && next.kind === base.kind) {
    const textsOf = (item: Item) =>
      touchTextKeys(base).filter((key) =>
        `${key}.`.startsWith(`${base.id}.${item.id}.`),
      );
    const touched = (item: Item) =>
      textsOf(item).some(
        (key) =>
          writing.includes(key) ||
          readTouchText(now, key) !== textIn(base, key),
      );
    const known = itemsOf(base) ?? [];
    const human = known.some(touched);
    const { items, removed } = planItems(base, next, touched);
    const part =
      next.kind === "choice"
        ? { ...next, options: items.filter((item) => "text" in item) }
        : next.kind === "list"
          ? { ...next, rows: items.filter((item) => "title" in item) }
          : next;
    for (const key of touchTextKeys(part)) {
      const was = textIn(base, key);
      const text = textIn(part, key);
      if (was !== null && text !== null && text !== was)
        run({ op: "set", key, text, was });
    }
    // 人がその間に直した選択肢・行は、AI が減らしても残す。
    const gone = removed.filter(
      (item) =>
        !touched(item) &&
        run({ op: "remove-item", partId: base.id, itemId: item.id }),
    );
    items.forEach((item, position) => {
      if (known.some(({ id }) => id === item.id)) return;
      // 並べ替えは、消して足す形で届く。ここで消せた物だけを足し直し、二重にも、人が消した物を戻すこともしない。
      const twin = known.find((old) => nameOf(old) === nameOf(item));
      if (human && twin && !gone.includes(twin)) return;
      const current = now
        .flatMap((page) => page.parts)
        .find((candidate) => candidate.id === base.id);
      const list = (current && itemsOf(current)) ?? [];
      const at = ({ id }: Item) => list.findIndex((other) => other.id === id);
      // AI の並びで手前にある物のうち、今も残っているいちばん近い物の後ろ。
      const ahead = items
        .slice(0, position)
        .findLast((candidate) => at(candidate) >= 0);
      const index = ahead ? at(ahead) + 1 : 0;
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
