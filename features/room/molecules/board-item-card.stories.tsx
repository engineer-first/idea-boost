import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardItemCard } from "./board-item-card";

/** 続きのキャンバスの読むだけの札。見本では板の座標の原点を枠の左上に置く。 */
const meta = {
  title: "Room/BoardItemCard",
  component: BoardItemCard,
  decorators: [
    (Story) => (
      <div className="relative h-[420px] w-[480px] bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: {
    x: 24,
    y: 24,
    width: 360,
    height: 320,
    title: "次に試すこと",
    moveLabel: "次に試すことを動かす",
    getZoom: () => 1,
    onMove: fn(),
    children: (
      <p className="text-sm leading-6">
        12月20日(日)になったら、A さんが同じ学部の 5 人に聞く
      </p>
    ),
  },
} satisfies Meta<typeof BoardItemCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 中身が少ないときは札を縮める。見出しを引きずって動かす。 */
export const Default: Story = { name: "中身が少ない" };

/** 中身が高さの上限を超えたら、札の中で送る。 */
export const Overflow: Story = {
  name: "中身が多い",
  args: {
    children: (
      <ul className="space-y-3 text-sm leading-6">
        {Array.from({ length: 12 }, (_, index) => `${index + 1}`).map(
          (number) => (
            <li
              key={number}
            >{`${number}. 募集の文を 1 枚書いて、学部の掲示に貼る`}</li>
          ),
        )}
      </ul>
    ),
  },
};

/** つながっていないときは動かせない。 */
export const Disabled: Story = { name: "動かせない", args: { disabled: true } };

/** 続きのキャンバスで選んだ札（選んだ物から AI に頼む）。見出しを押して選び、Shift で足す。 */
export const Selected: Story = {
  name: "選んでいる",
  args: { selected: true, pickKey: "outcome:map", onSelect: fn() },
};
