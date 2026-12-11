import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  buildContinuationCards,
  buildRoomContinuation,
} from "@/contracts/canvas-continuation.fixture";
import { ContinuationCards } from "./continuation-cards";

const meta = {
  title: "Room/ContinuationCards",
  component: ContinuationCards,
  decorators: [
    (Story) => (
      <div
        style={{
          position: "relative",
          width: 420,
          height: 900,
          background: "var(--ib-color-canvas)",
        }}
      >
        <Story />
      </div>
    ),
  ],
  args: {
    noteStyle: "bubble",
    continuation: buildRoomContinuation(),
  },
} satisfies Meta<typeof ContinuationCards>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果から続けたフリーボードの左に並ぶ、決定の札と戻る道。 */
export const Default: Story = {};

/** アイデアから始めた成果は、アイデアの札 1 枚だけ。 */
export const IdeaOnly: Story = {
  name: "アイデアだけ",
  args: {
    continuation: buildRoomContinuation({
      cards: buildContinuationCards(["前日の夕方に持ち物を知らせる"]),
    }),
  },
};

/** 付箋の形で使っている板。 */
export const Sticky: Story = {
  name: "付箋の形",
  args: { noteStyle: "sticky" },
};

/** AI に一緒に頼む物として選べる板では、札を押すと選ぶ（選んだ札は輪で示す）。 */
export const Selectable: Story = {
  name: "選べる札",
  args: { selected: new Set([2]), onSelect: () => {} },
};
