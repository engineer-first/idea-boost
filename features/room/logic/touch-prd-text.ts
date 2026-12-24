// 触れる画面案を、企画書の「画面と流れ」に入れる文にする。人が読んで直せる、画面ごとの 1 行。
import type { TouchPage, TouchPart } from "@/contracts/touch-screen";

export type TouchPrdLabels = {
  heading: string;
  choice: (items: string) => string;
  field: (label: string) => string;
  list: (items: string) => string;
  action: (label: string) => string;
  picked: string;
  separator: string;
};

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

function partText(part: TouchPart, labels: TouchPrdLabels): string {
  const join = (items: string[]) =>
    items.map(flat).filter(Boolean).join(labels.separator);
  switch (part.kind) {
    case "heading":
    case "body":
      return flat(part.text);
    case "choice": {
      const items = join(part.options.map((option) => option.text));
      return items && labels.choice(items);
    }
    case "field":
      return flat(part.label) && labels.field(flat(part.label));
    case "list": {
      const items = join(part.rows.map((row) => row.title));
      return items && labels.list(items);
    }
    case "action":
      return flat(part.label) && labels.action(flat(part.label));
    case "picked":
      return flat(part.label) || labels.picked;
  }
}

export function touchPrdText(
  pages: readonly TouchPage[],
  labels: TouchPrdLabels,
): string {
  return [
    `### ${labels.heading}`,
    ...pages.map((page, index) =>
      [
        `${index + 1}. **${flat(page.title) || index + 1}**`,
        ...page.parts.map((part) => partText(part, labels)).filter(Boolean),
      ].join(" / "),
    ),
  ].join("\n");
}
