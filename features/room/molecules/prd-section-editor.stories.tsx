import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { PrdSectionEditor, type PrdSlashSource } from "./prd-section-editor";

/** 手元の文書に、ほかの人のカーソルを置いた入力欄。 */
function Preview({
  body,
  peer,
  readOnly,
  slash,
}: {
  body: string;
  slash?: PrdSlashSource;
  peer?: { name: string; index: number; color: keyof typeof NOTE_COLOR_STYLES };
  readOnly?: boolean;
}) {
  const [state] = useState(() => {
    const doc = new Y.Doc();
    const text = doc.getText("prd:problem");
    text.insert(0, body);
    return { doc, text, awareness: new Awareness(doc) };
  });
  useEffect(() => {
    if (!peer) return;
    const at = Y.relativePositionToJSON(
      Y.createRelativePositionFromTypeIndex(state.text, peer.index),
    );
    const style = NOTE_COLOR_STYLES[peer.color];
    // use-prd-doc が色を当てた後の、ほかの人の状態。
    state.awareness.states.set(990001, {
      user: {
        name: peer.name,
        color: style.accentColor,
        colorLight: style.backgroundColor,
      },
      cursor: { anchor: at, head: at },
    });
    state.awareness.meta.set(990001, { clock: 1, lastUpdated: Date.now() });
    state.awareness.emit("change", [
      { added: [990001], updated: [], removed: [] },
      "remote",
    ]);
  }, [peer, state]);
  return (
    <div className="max-w-xl p-6">
      <p id="label" className="font-bold">
        課題
      </p>
      <PrdSectionEditor
        text={state.text}
        awareness={state.awareness}
        labelledBy="label"
        readOnly={readOnly}
        slash={slash}
      />
    </div>
  );
}

const meta = {
  title: "Room/PrdSectionEditor",
  component: Preview,
  args: {
    body: "空きコマに一人で過ごす 1 年生が多く、学び合う相手が見つからない。",
  },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** 淡い付箋の色の人でも、カーソルの線と名前の札の縁は濃い色で見える。 */
export const PalePeer: Story = {
  args: { peer: { name: "佐藤", index: 12, color: "orange" } },
};
/** 行末にいる長い名前は省略し、横にはみ出さない。 */
export const LongNameAtLineEnd: Story = {
  args: {
    peer: {
      name: "とても長い表示名のアカウントの人",
      index: 33,
      color: "slate",
    },
  },
};
/** サーバーが閉じた後。本文は読めるが書けない。 */
export const ReadOnly: Story = { args: { readOnly: true } };
/** 各自の AI が Markdown で書いた節も、人が打ったときと同じ見出し・点・四角・線で見せる。 */
export const MarkdownByAi: Story = {
  args: {
    body: [
      "# 最初に試すこと",
      "空きコマに**一人で過ごす** 1 年生に、相席の募集を出してもらう。",
      "## 使う人",
      "- 1 年生",
      "- 空きコマが多い人",
      "1. 募集を出す",
      "2. 参加する",
      "- [x] 聞き取りの相手を決める",
      "- [ ] 5 人に話を聞く",
      "> 一人だと課題が進まない（聞き取り）",
      "---",
      "```",
      "GET /api/rooms",
      "```",
    ].join("\n"),
  },
};
/** 空の欄。「/」で呼べることを、空の行の薄い文字で知らせる。 */
export const Empty: Story = {
  args: {
    body: "",
    slash: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      question: "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマ勉強マッチ",
      onAskAi: () => {},
    },
  },
};
/** 表。文書には Markdown の表（| 区切り）のまま入る。Tab でセルを移り、辺の「+」で行と列を足す。 */
export const Table: Story = {
  args: {
    body: [
      "## 最初の機能",
      "| 機能 | 誰が使う | 優先度 |",
      "| --- | --- | --- |",
      "| 相席の募集を出す | 空きコマの 1 年生 | 高 |",
      "| 募集に参加する | 同じ授業の人 | 高 |",
      "| 学び合った記録を残す | 参加した人 | 中 |",
    ].join("\n"),
  },
};
/** 読むだけのとき（サーバーが閉じた後）は、表の「+」を出さない。 */
export const TableReadOnly: Story = {
  args: { ...Table.args, readOnly: true },
};
