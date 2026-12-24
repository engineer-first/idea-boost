import { z } from "zod";
import {
  TOUCH_LABEL_MAX,
  TOUCH_OPTIONS_MAX,
  TOUCH_PARTS_MAX,
  TOUCH_ROWS_MAX,
  TOUCH_TEXT_MAX,
  TouchIdSchema,
  TouchOptionSchema,
  type TouchPage,
  TouchPagesSchema,
  type TouchPart,
  TouchPartSchema,
  TouchRowSchema,
} from "./touch-screen";

/**
 * 触れる画面案を直す操作。画面と RoomDO が同じ純関数で当てる。
 * 部品 1 つずつの操作だけを持ち、画面全体の差し替えは持たない（ほかの人の直しを巻き込んで消さないため）。
 */
/** 1 通で送れる操作の数。 */
export const TOUCH_OPS_MAX = 20;
/** 直した後の画面 1 枚の文字数（JSON）の上限。AI から受け取る上限より、人が書き足せる分だけ広い。 */
export const TOUCH_PAGES_JSON_MAX = 24_000;

/**
 * 文 1 つを指す鍵。
 * `<部品>`（見出し・文）／`<部品>.label`／`<部品>.placeholder`／`<部品>.<選択肢>`／
 * `<部品>.<行>.title`／`<部品>.<行>.note`／`<画面>.title`（タブの名前）。
 */
export const TouchTextKeySchema = z
  .string()
  .max(130)
  .regex(/^[A-Za-z0-9_-]{1,40}(\.[A-Za-z0-9_-]{1,40}){0,2}$/);

export const TouchItemSchema = z.union([TouchRowSchema, TouchOptionSchema]);
export const TouchOpSchema = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("set"),
    key: TouchTextKeySchema,
    text: z.string().max(TOUCH_TEXT_MAX),
    /** この文のままのときだけ書き換える（元に戻す操作が、ほかの人の直しを消さないため）。 */
    was: z.string().max(TOUCH_TEXT_MAX).optional(),
  }),
  z.strictObject({
    op: z.literal("insert"),
    pageId: TouchIdSchema,
    index: z.int().min(0).max(TOUCH_PARTS_MAX),
    part: TouchPartSchema,
  }),
  z.strictObject({ op: z.literal("remove"), partId: TouchIdSchema }),
  /** 同じ画面の中で並べ替える。index は、いったん抜いた後の並びでの位置。 */
  z.strictObject({
    op: z.literal("move"),
    partId: TouchIdSchema,
    index: z.int().min(0).max(TOUCH_PARTS_MAX),
  }),
  z.strictObject({
    op: z.literal("add-item"),
    partId: TouchIdSchema,
    index: z.int().min(0).max(Math.max(TOUCH_OPTIONS_MAX, TOUCH_ROWS_MAX)),
    item: TouchItemSchema,
  }),
  z.strictObject({
    op: z.literal("remove-item"),
    partId: TouchIdSchema,
    itemId: TouchIdSchema,
  }),
]);
export type TouchOp = z.infer<typeof TouchOpSchema>;
export const TouchOpsSchema = z.array(TouchOpSchema).min(1).max(TOUCH_OPS_MAX);

/** 操作が触る文の鍵の頭。だれかが書いている物を消さないための照合に使う。 */
export function touchOpTarget(
  op: TouchOp,
): { key: string; whole: boolean } | null {
  switch (op.op) {
    case "set":
      return { key: op.key, whole: false };
    case "remove":
      return { key: op.partId, whole: true };
    case "remove-item":
      return { key: `${op.partId}.${op.itemId}`, whole: true };
    default:
      return null;
  }
}

/** ほかの人が書いている文（keys）に、この操作がぶつかるか。 */
export function touchOpBlocked(op: TouchOp, keys: readonly string[]): boolean {
  const target = touchOpTarget(op);
  return (
    target !== null &&
    keys.some(
      (key) =>
        key === target.key ||
        (target.whole && key.startsWith(`${target.key}.`)),
    )
  );
}

type Slot = { max: number; text: string; write: (text: string) => TouchPart };

function partSlot(part: TouchPart, rest: readonly string[]): Slot | null {
  const [name, field] = rest;
  if (part.kind === "heading" || part.kind === "body")
    return rest.length === 0
      ? {
          max: TOUCH_TEXT_MAX,
          text: part.text,
          write: (text) => ({ ...part, text }),
        }
      : null;
  if (part.kind === "list") {
    const row = part.rows.find((item) => item.id === name);
    if (!row || (field !== "title" && field !== "note")) return null;
    return {
      max: field === "title" ? TOUCH_LABEL_MAX : TOUCH_TEXT_MAX,
      text: row[field],
      write: (text) => ({
        ...part,
        rows: part.rows.map((item) =>
          item === row ? { ...item, [field]: text } : item,
        ),
      }),
    };
  }
  if (rest.length !== 1) return null;
  if (name === "label")
    return {
      max: TOUCH_LABEL_MAX,
      text: part.label,
      write: (text) => ({ ...part, label: text }),
    };
  if (part.kind === "field" && name === "placeholder")
    return {
      max: TOUCH_LABEL_MAX,
      text: part.placeholder,
      write: (text) => ({ ...part, placeholder: text }),
    };
  if (part.kind === "choice") {
    const option = part.options.find((item) => item.id === name);
    if (option)
      return {
        max: TOUCH_LABEL_MAX,
        text: option.text,
        write: (text) => ({
          ...part,
          options: part.options.map((item) =>
            item === option ? { ...item, text } : item,
          ),
        }),
      };
  }
  return null;
}

/** 鍵の指す文。無ければ null。 */
export function readTouchText(
  pages: readonly TouchPage[],
  key: string,
): string | null {
  const [head, ...rest] = key.split(".");
  const page = pages.find((item) => item.id === head);
  if (page) return rest.length === 1 && rest[0] === "title" ? page.title : null;
  const part = pages
    .flatMap((item) => item.parts)
    .find((item) => item.id === head);
  return part ? (partSlot(part, rest)?.text ?? null) : null;
}

/** 画面 1 枚の中のすべての文の鍵。 */
export function touchTextKeys(part: TouchPart): string[] {
  switch (part.kind) {
    case "heading":
    case "body":
      return [part.id];
    case "choice":
      return [
        `${part.id}.label`,
        ...part.options.map((option) => `${part.id}.${option.id}`),
      ];
    case "field":
      return [`${part.id}.label`, `${part.id}.placeholder`];
    case "list":
      return part.rows.flatMap((row) => [
        `${part.id}.${row.id}.title`,
        `${part.id}.${row.id}.note`,
      ]);
    case "action":
    case "picked":
      return [`${part.id}.label`];
  }
}

export type TouchOpResult = { pages: TouchPage[]; undo: TouchOp };

function insertAt<T>(items: readonly T[], index: number, item: T): T[] {
  return [...items.slice(0, index), item, ...items.slice(index)];
}

/**
 * 操作 1 つを当てる。当てられない（もう無い・上限を超える・id が重なる）ときは null。
 * undo は、この操作だけを取り消す操作。
 */
export function applyTouchOp(
  pages: readonly TouchPage[],
  op: TouchOp,
): TouchOpResult | null {
  const replacePart = (part: TouchPart): TouchPage[] =>
    pages.map((page) => ({
      ...page,
      parts: page.parts.map((item) => (item.id === part.id ? part : item)),
    }));
  if (op.op === "set") {
    const [head, ...rest] = op.key.split(".");
    const undo = (before: string): TouchOp => ({
      op: "set",
      key: op.key,
      text: before,
      was: op.text,
    });
    const page = pages.find((item) => item.id === head);
    if (page) {
      if (
        rest.length !== 1 ||
        rest[0] !== "title" ||
        op.text.length > TOUCH_LABEL_MAX ||
        (op.was !== undefined && op.was !== page.title)
      )
        return null;
      return {
        pages: pages.map((item) =>
          item === page ? { ...item, title: op.text } : item,
        ),
        undo: undo(page.title),
      };
    }
    const part = pages
      .flatMap((item) => item.parts)
      .find((item) => item.id === head);
    const slot = part ? partSlot(part, rest) : null;
    if (
      !slot ||
      op.text.length > slot.max ||
      (op.was !== undefined && op.was !== slot.text)
    )
      return null;
    return { pages: replacePart(slot.write(op.text)), undo: undo(slot.text) };
  }
  if (op.op === "insert") {
    const page = pages.find((item) => item.id === op.pageId);
    const taken = pages.some(
      (item) =>
        item.id === op.part.id ||
        item.parts.some((part) => part.id === op.part.id),
    );
    if (
      !page ||
      taken ||
      op.part.id === "root" ||
      page.parts.length >= TOUCH_PARTS_MAX ||
      !hasUniqueItems(op.part)
    )
      return null;
    return {
      pages: pages.map((item) =>
        item === page
          ? { ...item, parts: insertAt(item.parts, op.index, op.part) }
          : item,
      ),
      undo: { op: "remove", partId: op.part.id },
    };
  }
  const page = pages.find((item) =>
    item.parts.some((part) => part.id === op.partId),
  );
  const index = page?.parts.findIndex((part) => part.id === op.partId) ?? -1;
  const part = page?.parts[index];
  if (!page || !part) return null;
  if (op.op === "remove" || op.op === "move") {
    const rest = page.parts.filter((item) => item !== part);
    return {
      pages: pages.map((item) =>
        item === page
          ? {
              ...item,
              parts: op.op === "move" ? insertAt(rest, op.index, part) : rest,
            }
          : item,
      ),
      undo:
        op.op === "move"
          ? { op: "move", partId: part.id, index }
          : { op: "insert", pageId: page.id, index, part },
    };
  }
  if (op.op === "add-item") {
    let next: TouchPart;
    if (part.kind === "choice" && "text" in op.item) {
      if (
        part.options.length >= TOUCH_OPTIONS_MAX ||
        op.item.id === "label" ||
        part.options.some((item) => item.id === op.item.id)
      )
        return null;
      next = { ...part, options: insertAt(part.options, op.index, op.item) };
    } else if (part.kind === "list" && "title" in op.item) {
      if (
        part.rows.length >= TOUCH_ROWS_MAX ||
        part.rows.some((item) => item.id === op.item.id)
      )
        return null;
      next = { ...part, rows: insertAt(part.rows, op.index, op.item) };
    } else return null;
    return {
      pages: replacePart(next),
      undo: { op: "remove-item", partId: part.id, itemId: op.item.id },
    };
  }
  if (part.kind !== "choice" && part.kind !== "list") return null;
  const items = part.kind === "choice" ? part.options : part.rows;
  const at = items.findIndex((item) => item.id === op.itemId);
  const item = items[at];
  // 最後の 1 つは残す。全部いらなければ部品ごと消す。
  if (!item || items.length <= 1) return null;
  return {
    pages: replacePart(
      part.kind === "choice"
        ? { ...part, options: part.options.filter((_, i) => i !== at) }
        : { ...part, rows: part.rows.filter((_, i) => i !== at) },
    ),
    undo: { op: "add-item", partId: part.id, index: at, item },
  };
}

function hasUniqueItems(part: TouchPart): boolean {
  if (part.kind !== "choice" && part.kind !== "list") return true;
  const ids = (part.kind === "choice" ? part.options : part.rows).map(
    (item) => item.id,
  );
  return (
    ids.length > 0 &&
    new Set(ids).size === ids.length &&
    !(part.kind === "choice" && ids.includes("label"))
  );
}

/** 操作を順に当てる。1 つでも当てられない・大きくなりすぎるときは、どれも当てずに null。undo は当てる順に並ぶ。 */
export function applyTouchOps(
  pages: readonly TouchPage[],
  ops: readonly TouchOp[],
): { pages: TouchPage[]; undo: TouchOp[] } | null {
  let next = [...pages];
  const undo: TouchOp[] = [];
  for (const op of ops) {
    const result = applyTouchOp(next, op);
    if (!result) return null;
    next = result.pages;
    undo.unshift(result.undo);
  }
  return JSON.stringify(next).length <= TOUCH_PAGES_JSON_MAX
    ? { pages: next, undo }
    : null;
}

// ---- 続きのルームで配る形 ----
/** 1 つの続きのルームに置ける触れる画面案の数。 */
export const TOUCH_SCREEN_CARDS_MAX = 40;
export const TouchScreenStateSchema = z.object({
  /** 元の成果のグラフのカードの id。 */
  cardId: z.guid(),
  /** 直すたびに 1 ずつ増える。古い知らせで新しい画面を戻さないために使う。 */
  revision: z.int().nonnegative(),
  pages: TouchPagesSchema,
});
export type TouchScreenState = z.infer<typeof TouchScreenStateSchema>;
/** 読めない画面案（知らない部品など）は、それだけを落とす。ルーム全体を開けなくしない。 */
export const TouchScreenStatesSchema = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const parsed = TouchScreenStateSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }),
);

/** 書いている印が切れるまで。書いている間は TOUCH_WRITING_RENEW_MS ごとに送り直す。 */
export const TOUCH_WRITING_MS = 20_000;
export const TOUCH_WRITING_RENEW_MS = 8_000;
/** ほかの人が書いている文。だれが書いているかは入れない。 */
export const TouchWritingSchema = z.strictObject({
  cardId: z.guid(),
  key: TouchTextKeySchema,
});
export type TouchWriting = z.infer<typeof TouchWritingSchema>;
/** 一度に配る、書いている文の数。 */
export const TOUCH_WRITINGS_MAX = 200;
export const TouchWritingsSchema = z
  .array(TouchWritingSchema)
  .max(TOUCH_WRITINGS_MAX);
