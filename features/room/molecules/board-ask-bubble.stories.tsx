import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { AskChips } from "./ask-chips";
import { BoardAskBubble } from "./board-ask-bubble";

const meta = {
  title: "Room/BoardAskBubble",
  component: BoardAskBubble,
  args: {
    from: "#2・夜も使いたい の先に書く",
    count: 2,
    mode: { kind: "compose" },
    onPlace: fn(async () => true),
    placing: false,
    error: null,
    chips: (
      <AskChips
        chips={[
          { key: "graph:2", label: "#2" },
          { key: "note:n1", label: "夜も使いたい" },
        ]}
        onRemove={fn()}
      />
    ),
  },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardAskBubble>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 書いて送ると AI に頼むカードになる。自分で書くだけなら「メモで置く」。 */
export const Compose: Story = { name: "書く" };

/** 選んだのが自分の回答待ちのカードなら、自分の Claude で実行する入口を出す。 */
export const Run: Story = {
  name: "回答待ちのカード",
  args: { count: 1, chips: undefined, mode: { kind: "run", url: "#" } },
};

export const PlaceError: Story = {
  name: "置けなかった",
  args: { error: "カードを置けませんでした。もう一度置いてください。" },
};
