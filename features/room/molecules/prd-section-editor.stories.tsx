import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { PrdSectionEditor } from "./prd-section-editor";

/** 手元の文書に、ほかの人のカーソルを置いた入力欄。 */
function Preview({
  body,
  peer,
  readOnly,
}: {
  body: string;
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
