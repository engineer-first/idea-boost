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
type Item = { id: string };
const itemsOf = (part: TouchPart): Item[] | null =>
  part.kind === "choice"
    ? part.options
    : part.kind === "list"
      ? part.rows
      : null;

/** AI は選択肢と行を並びで返すので、受け取った時点の id を上から順に付け直す。増えた分は新しい id。 */
function withBaseIds(base: TouchPart, next: TouchPart): TouchPart {
  const before = itemsOf(base);
  if (!before) return next;
  const named = <T extends Item>(items: T[]) =>
    items.map((item, index) => ({
      ...item,
      id: before[index]?.id ?? freshId(),
    }));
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
    before.slice(items.length).forEach((item) => {
      // 人がその間に直した選択肢・行は、AI が減らしても残す。
      const keys = touchTextKeys(base).filter((key) =>
        key.startsWith(`${base.id}.${item.id}`),
      );
      if (keys.every((key) => readTouchText(now, key) === textIn(base, key)))
        run({ op: "remove-item", partId: base.id, itemId: item.id });
    });
    (part.kind === "choice"
      ? part.options
      : part.kind === "list"
        ? part.rows
        : []
    )
      .slice(before.length)
      .forEach((item) => {
        const current = now
          .flatMap((page) => page.parts)
          .find((candidate) => candidate.id === base.id);
        const index = current ? (itemsOf(current)?.length ?? 0) : 0;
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
