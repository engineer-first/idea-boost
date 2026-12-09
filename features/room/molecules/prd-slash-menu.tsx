"use client";

import {
  Bot,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  MessageCircleQuestion,
  Minus,
  Quote,
  Table,
  Target,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type CSSProperties, useEffect, useRef } from "react";
import {
  isPrdSlashFormatId,
  type PrdSlashItem,
  type PrdSlashItemId,
} from "../logic/prd-markdown";

const ICONS: Record<PrdSlashItemId, LucideIcon> = {
  "heading-1": Heading1,
  "heading-2": Heading2,
  "heading-3": Heading3,
  bullet: List,
  numbered: ListOrdered,
  todo: ListChecks,
  quote: Quote,
  code: Code,
  divider: Minus,
  table: Table,
  issue: Target,
  question: MessageCircleQuestion,
  idea: Lightbulb,
  "ask-ai": Bot,
};

export type PrdSlashMenuItem = PrdSlashItem & {
  /** 入れる文の先頭（決めた課題など）。選ぶ前に何が入るかを見せる。 */
  preview?: string;
};

export type PrdSlashMenuProps = {
  id: string;
  /** 絞り込んだ後の項目。書式、このルームで決めたことの順。 */
  items: PrdSlashMenuItem[];
  active: number;
  onPick: (item: PrdSlashMenuItem) => void;
  onHover: (index: number) => void;
  style?: CSSProperties;
};

export function prdSlashOptionId(menuId: string, item: PrdSlashItemId): string {
  return `${menuId}-${item}`;
}

/**
 * PRD の入力欄で「/」を打つと出る一覧。フォーカスは入力欄に残したまま、
 * 上下キー・Enter・Esc は入力欄が受けて、ここは選ばれている項目を見せる。
 */
export function PrdSlashMenu({
  id,
  items,
  active,
  onPick,
  onHover,
  style,
}: PrdSlashMenuProps) {
  const t = useTranslations("app.outcomePrd.editor");
  const list = useRef<HTMLDivElement>(null);
  const activeId = items[active]?.id;
  useEffect(() => {
    if (!activeId) return;
    const option = list.current?.querySelector(
      `#${CSS.escape(prdSlashOptionId(id, activeId))}`,
    );
    if (option && "scrollIntoView" in option)
      option.scrollIntoView({ block: "nearest" });
  }, [id, activeId]);
  const groups = [
    { key: "format", label: t("groupFormat"), format: true },
    { key: "room", label: t("groupRoom"), format: false },
  ] as const;
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      aria-label={t("menu")}
      style={style}
      className="absolute z-50 max-h-80 w-72 max-w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-tool"
    >
      {groups.map((group) => {
        const entries = items
          .map((item, index) => ({ item, index }))
          .filter(({ item }) => isPrdSlashFormatId(item.id) === group.format);
        if (entries.length === 0) return null;
        return (
          // 見出しは見た目の区切り。読み上げは項目の名前で足りるので外す。
          <div key={group.key} role="presentation">
            <p
              aria-hidden="true"
              className="px-2 pt-2 pb-1 text-xs text-muted-foreground"
            >
              {group.label}
            </p>
            {entries.map(({ item, index }) => {
              const Icon = ICONS[item.id];
              const selected = index === active;
              return (
                <div
                  key={item.id}
                  id={prdSlashOptionId(id, item.id)}
                  role="option"
                  tabIndex={-1}
                  aria-selected={selected}
                  aria-label={item.label}
                  aria-describedby={
                    item.preview
                      ? `${prdSlashOptionId(id, item.id)}-preview`
                      : undefined
                  }
                  // 押してもフォーカスを入力欄に残す。
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onPick(item);
                  }}
                  onMouseMove={() => {
                    if (!selected) onHover(index);
                  }}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1 ${selected ? "bg-accent text-accent-foreground" : ""}`}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm">{item.label}</span>
                    {item.preview ? (
                      <span
                        id={`${prdSlashOptionId(id, item.id)}-preview`}
                        className="block truncate text-xs text-muted-foreground"
                      >
                        {item.preview}
                      </span>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
