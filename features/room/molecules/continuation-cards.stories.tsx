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
      // 重ねた札はサーバーの列（fixture は x = 152, y = 300）の右上にそろえて左へ広がるので、枠の中へずらす。
      <div
        style={{
          position: "relative",
          width: 580,
          height: 660,
          overflow: "hidden",
          background: "var(--ib-color-canvas)",
        }}
      >
        <div style={{ position: "absolute", left: 180, top: -260 }}>
          <Story />
        </div>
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

/** 成果から続けたフリーボードの左に重ねて置く、決定の札。採用したアイデアがいちばん手前で大きい。 */
export const Default: Story = {};

/** 課題・問いが長いと、その本文が隠れない所まで手前の札を下げる。アイデアが長いと札を伸ばす。 */
export const LongTexts: Story = {
  name: "長い文",
  args: {
    continuation: buildRoomContinuation({
      cards: buildContinuationCards([
        "サークルの新歓の準備がいつも直前になり、当日に足りない物が見つかって買いに走っている",
        "どうすれば、前の日のうちに全員が自分の持ち物を確かめ終えられるだろうか",
        "前日の夕方に、担当ごとの持ち物を写真つきで知らせて、確かめたら印を付けてもらう",
      ]),
    }),
  },
};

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
