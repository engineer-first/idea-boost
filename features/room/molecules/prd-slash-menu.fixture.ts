import { PRD_SLASH_KEYWORDS } from "../logic/prd-markdown";
import type { PrdSlashMenuItem } from "./prd-slash-menu";

/** 「/」の一覧の全項目（stories 用）。決めた内容は試験用の文。 */
export function prdSlashMenuItemsFixture(): PrdSlashMenuItem[] {
  const item = (
    id: PrdSlashMenuItem["id"],
    label: string,
    preview?: string,
  ): PrdSlashMenuItem => ({
    id,
    label,
    keywords: PRD_SLASH_KEYWORDS[id],
    ...(preview ? { preview } : {}),
  });
  return [
    item("heading-1", "見出し1"),
    item("heading-2", "見出し2"),
    item("heading-3", "見出し3"),
    item("bullet", "箇条書き"),
    item("numbered", "番号付きリスト"),
    item("todo", "ToDo リスト"),
    item("quote", "引用"),
    item("code", "コードブロック"),
    item("divider", "区切り線"),
    item("table", "テーブル"),
    item(
      "issue",
      "決めた課題を入れる",
      "空きコマに一緒に勉強する仲間が見つからない",
    ),
    item(
      "question",
      "決めた問いを入れる",
      "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
    ),
    item("idea", "選んだアイデアを入れる", "空きコマ勉強マッチ"),
    item("ask-ai", "自分の AI に頼む"),
  ];
}
