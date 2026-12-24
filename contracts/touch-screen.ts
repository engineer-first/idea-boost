import { z } from "zod";

/**
 * 触れる画面案。続きのキャンバスで AI に頼んだ返事を、押せて直せる小さな画面として持つ。
 * AI は決めた部品の名前と中身だけを返し、HTML・コード・リンクは受け取らない。
 * AI とやり取りする形（wire）は A2UI v1.0 に寄せた平たい部品の一覧、保存と画面の形は画面ごとに並べた部品。
 */
/** AI から受け取る JSON の文字数の上限。 */
export const TOUCH_SCREEN_JSON_MAX = 16_000;
export const TOUCH_SCREENS_MAX = 5;
/** 1 つの画面に置ける部品の数。 */
export const TOUCH_PARTS_MAX = 12;
export const TOUCH_OPTIONS_MAX = 6;
export const TOUCH_ROWS_MAX = 6;
export const TOUCH_TEXT_MAX = 200;
/** 画面の名前・選択肢・ボタンなど、短い言葉の上限。 */
export const TOUCH_LABEL_MAX = 60;

export const TouchIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const text = z.string().trim().min(1).max(TOUCH_TEXT_MAX);
const label = z.string().trim().min(1).max(TOUCH_LABEL_MAX);
// 人は言葉を空にもできる（書き直す途中）。画面には「書く」と薄く出す。
const editableText = z.string().max(TOUCH_TEXT_MAX);
const editableLabel = z.string().max(TOUCH_LABEL_MAX);

// ---- 保存と画面の形 ----
export const TouchOptionSchema = z.strictObject({
  id: TouchIdSchema,
  text: editableLabel,
});
export const TouchRowSchema = z.strictObject({
  id: TouchIdSchema,
  title: editableLabel,
  note: editableText,
});
export const TouchPartSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("heading"),
    text: editableText,
  }),
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("body"),
    text: editableText,
  }),
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("choice"),
    label: editableLabel,
    options: z.array(TouchOptionSchema).max(TOUCH_OPTIONS_MAX),
  }),
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("field"),
    label: editableLabel,
    placeholder: editableLabel,
  }),
  /** 店の行のような一覧。押すと、その行を選んで goTo の画面へ進む。 */
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("list"),
    rows: z.array(TouchRowSchema).max(TOUCH_ROWS_MAX),
    goTo: TouchIdSchema.nullable(),
  }),
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("action"),
    label: editableLabel,
    goTo: TouchIdSchema.nullable(),
  }),
  /** 前の画面で選んだ・書いた物をそのまま出す。of は choice・list・field の id。 */
  z.strictObject({
    id: TouchIdSchema,
    kind: z.literal("picked"),
    label: editableLabel,
    of: TouchIdSchema.nullable(),
  }),
]);
export const TouchPageSchema = z.strictObject({
  id: TouchIdSchema,
  title: editableLabel,
  parts: z.array(TouchPartSchema).max(TOUCH_PARTS_MAX),
});
export const TouchPagesSchema = z
  .array(TouchPageSchema)
  .min(1)
  .max(TOUCH_SCREENS_MAX);

export type TouchPart = z.infer<typeof TouchPartSchema>;
export type TouchPartKind = TouchPart["kind"];
export type TouchPage = z.infer<typeof TouchPageSchema>;

// ---- AI とやり取りする形 ----
const id = TouchIdSchema.describe(
  "英数字・-・_ だけの短い ID。全体で重ならない",
);
const goTo = TouchIdSchema.optional().describe(
  "押すと移る Screen の id。省くと次の画面",
);
/** 部品 1 つ。AI に見せる道具の入力の形にもなる。 */
export const TouchWirePartSchema = z.discriminatedUnion("component", [
  z.object({ id, component: z.literal("Heading"), text }),
  z.object({ id, component: z.literal("Body"), text }),
  z.object({
    id,
    component: z.literal("Choice"),
    label: editableLabel.optional(),
    options: z.array(label).min(2).max(TOUCH_OPTIONS_MAX),
  }),
  z.object({
    id,
    component: z.literal("Field"),
    label,
    placeholder: editableLabel.optional(),
  }),
  z.object({
    id,
    component: z.literal("List"),
    items: z
      .array(z.object({ title: label, note: editableText.optional() }))
      .min(1)
      .max(TOUCH_ROWS_MAX),
    goTo,
  }),
  z.object({ id, component: z.literal("Action"), label, goTo }),
  z.object({
    id,
    component: z.literal("Picked"),
    label: editableLabel.optional(),
    of: TouchIdSchema.optional().describe(
      "前の画面の Choice・List・Field の id。選んだ物がここに出る",
    ),
  }),
]);
const children = (max: number) => z.array(TouchIdSchema).min(1).max(max);
export const TouchWireSchema = z.object({
  components: z
    .array(
      z.discriminatedUnion("component", [
        z.object({
          id: z.literal("root"),
          component: z.literal("Flow"),
          children: children(TOUCH_SCREENS_MAX).describe(
            "Screen の id を、使う順に",
          ),
        }),
        z.object({
          id,
          component: z.literal("Screen"),
          title: label.describe("タブに出る短い名前（2〜6 文字）"),
          children: children(TOUCH_PARTS_MAX).describe(
            "部品の id を、上から順に",
          ),
        }),
        ...TouchWirePartSchema.options,
      ]),
    )
    .min(3)
    .max(1 + TOUCH_SCREENS_MAX * (TOUCH_PARTS_MAX + 1)),
});
type WirePart = z.infer<typeof TouchWirePartSchema>;

/** AI の部品 1 つを、保存の形にする。 */
export function fromWirePart(part: WirePart): TouchPart {
  switch (part.component) {
    case "Heading":
      return { id: part.id, kind: "heading", text: part.text };
    case "Body":
      return { id: part.id, kind: "body", text: part.text };
    case "Choice":
      return {
        id: part.id,
        kind: "choice",
        label: part.label ?? "",
        options: part.options.map((option, index) => ({
          id: `o${index + 1}`,
          text: option,
        })),
      };
    case "Field":
      return {
        id: part.id,
        kind: "field",
        label: part.label,
        placeholder: part.placeholder ?? "",
      };
    case "List":
      return {
        id: part.id,
        kind: "list",
        rows: part.items.map((item, index) => ({
          id: `r${index + 1}`,
          title: item.title,
          note: item.note ?? "",
        })),
        goTo: part.goTo ?? null,
      };
    case "Action":
      return {
        id: part.id,
        kind: "action",
        label: part.label,
        goTo: part.goTo ?? null,
      };
    case "Picked":
      return {
        id: part.id,
        kind: "picked",
        label: part.label ?? "",
        of: part.of ?? null,
      };
  }
}

export type TouchParseResult =
  | { ok: true; pages: TouchPage[] }
  /** AI が読んで直せる、崩れた所の一覧。 */
  | { ok: false; issues: string[] };

const ISSUES_MAX = 8;
function fail(issues: string[]): TouchParseResult {
  return { ok: false, issues: issues.slice(0, ISSUES_MAX) };
}

/**
 * AI が書いた画面を検査する。知らない部品・切れた JSON・大きすぎるデータは受けない（呼ぶ側が文章の返事に落とす）。
 * 決めた項目のほかに付いた項目は、読まずに捨てる。
 */
export function parseTouchScreen(raw: unknown): TouchParseResult {
  let value = raw;
  if (typeof raw === "string") {
    if (raw.length > TOUCH_SCREEN_JSON_MAX)
      return fail([`大きすぎます。${TOUCH_SCREEN_JSON_MAX} 文字までです。`]);
    try {
      value = JSON.parse(raw);
    } catch {
      return fail([
        "JSON として読めません。途中で切れていないか確かめてください。",
      ]);
    }
  } else if ((JSON.stringify(raw) ?? "").length > TOUCH_SCREEN_JSON_MAX)
    return fail([`大きすぎます。${TOUCH_SCREEN_JSON_MAX} 文字までです。`]);
  const parsed = TouchWireSchema.safeParse(value);
  if (!parsed.success)
    return fail(
      parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "screen"}: ${issue.message}`,
      ),
    );
  const { components } = parsed.data;
  const byId = new Map(components.map((item) => [item.id, item]));
  if (byId.size !== components.length)
    return fail(["id が重なっています。全体で重ならない id にしてください。"]);
  const root = byId.get("root");
  if (root?.component !== "Flow")
    return fail(['id が "root" の Flow がありません。']);
  const issues: string[] = [];
  const used = new Set<string>(["root"]);
  const take = (childId: string, owner: string) => {
    const child = byId.get(childId);
    if (!child)
      issues.push(`${owner} の children の ${childId} がありません。`);
    else if (used.has(childId))
      issues.push(`${childId} を 2 か所で使っています。`);
    else {
      used.add(childId);
      return child;
    }
    return null;
  };
  const pages: TouchPage[] = [];
  for (const screenId of root.children) {
    const screen = take(screenId, "root");
    if (!screen) continue;
    if (screen.component !== "Screen") {
      issues.push(
        `root の children に置けるのは Screen だけです（${screenId}）。`,
      );
      continue;
    }
    const parts: TouchPart[] = [];
    for (const partId of screen.children) {
      const part = take(partId, screenId);
      if (!part) continue;
      if (part.component === "Flow" || part.component === "Screen")
        issues.push(`${screenId} の中に ${part.component} は置けません。`);
      else parts.push(fromWirePart(part));
    }
    pages.push({ id: screen.id, title: screen.title, parts });
  }
  pages.slice(0, -1).forEach((page) => {
    if (
      !page.parts.some((part) => part.kind === "action" || part.kind === "list")
    )
      issues.push(
        `${page.id} から次へ進めません。Action か List を 1 つ入れてください。`,
      );
  });
  return issues.length > 0 ? fail(issues) : { ok: true, pages };
}

function toWirePart(part: TouchPart): Record<string, unknown> {
  switch (part.kind) {
    case "heading":
      return { id: part.id, component: "Heading", text: part.text };
    case "body":
      return { id: part.id, component: "Body", text: part.text };
    case "choice":
      return {
        id: part.id,
        component: "Choice",
        label: part.label,
        options: part.options.map((option) => option.text),
      };
    case "field":
      return {
        id: part.id,
        component: "Field",
        label: part.label,
        placeholder: part.placeholder,
      };
    case "list":
      return {
        id: part.id,
        component: "List",
        items: part.rows.map(({ title, note }) => ({ title, note })),
        ...(part.goTo ? { goTo: part.goTo } : {}),
      };
    case "action":
      return {
        id: part.id,
        component: "Action",
        label: part.label,
        ...(part.goTo ? { goTo: part.goTo } : {}),
      };
    case "picked":
      return {
        id: part.id,
        component: "Picked",
        label: part.label,
        ...(part.of ? { of: part.of } : {}),
      };
  }
}

/** 今の画面を、AI に渡す形へ戻す。人が直した言葉も入る。 */
export function toTouchWire(pages: readonly TouchPage[]): {
  components: Record<string, unknown>[];
} {
  return {
    components: [
      {
        id: "root",
        component: "Flow",
        children: pages.map((page) => page.id),
      },
      ...pages.flatMap((page) => [
        {
          id: page.id,
          component: "Screen",
          title: page.title,
          children: page.parts.map((part) => part.id),
        },
        ...page.parts.map(toWirePart),
      ]),
    ],
  };
}

/** AI に渡す、画面の書き方。 */
export const TOUCH_SCREEN_GUIDE =
  "screen は、盤面でそのまま押して試せる小さな画面です。components に部品を平たく並べ、id で親子をつなぎます。" +
  'id "root" の Flow が Screen を使う順に持ち、Screen が部品を上から順に持ちます。' +
  "使えるのは Heading（見出し）・Body（短い文）・Choice（1 つ選ぶ）・Field（入力欄）・List（押すと選んで進む行）・Action（進むボタン）・Picked（前の画面で選んだ物を出す）だけです。HTML・リンク・画像は使えません。" +
  "2〜4 画面、1 画面に 2〜5 部品で、決めたアイデアをはじめて使う人の流れにしてください。最後の画面のほかは、Action か List を 1 つ入れます。" +
  "後の画面では Picked の of に Choice・List・Field の id を入れ、選んだ物が次に効くようにします。言葉は使う人に見せる短い日本語で、架空の例を入れてください。" +
  '例：{"components":[{"id":"root","component":"Flow","children":["s1","s2"]},{"id":"s1","component":"Screen","title":"気分","children":["h1","c1","a1"]},{"id":"h1","component":"Heading","text":"今日の気分は？"},{"id":"c1","component":"Choice","options":["がっつり","軽め"]},{"id":"a1","component":"Action","label":"店を見る","goTo":"s2"},{"id":"s2","component":"Screen","title":"決まり","children":["h2","p1"]},{"id":"h2","component":"Heading","text":"ここに決まり"},{"id":"p1","component":"Picked","label":"気分","of":"c1"}]}';
