import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { IdeaMapCardDeck } from "./idea-map-card-deck";
import { ideaMapCardDeckNotes } from "./idea-map-card-deck.fixture";

// スマホ縦の 3-3 で、付箋を 1 枚ずつ大きなカードで読み、指で動かして 2 軸マップへ置く（案 B）。
// 盤面が無い単体表示では、画面の上半分をマップ面として扱い、動かすと影が出る。
const meta = {
  title: "Room/IdeaMapCardDeck",
  component: IdeaMapCardDeck,
  parameters: { layout: "fullscreen" },
  args: {
    notes: ideaMapCardDeckNotes,
    getPlaneRect: () => ({ left: 24, top: 40, right: 366, bottom: 380 }),
    onPlace: fn(() => true),
  },
  decorators: [
    (Story) => (
      <div className="relative flex h-[844px] w-[390px] items-end justify-center bg-canvas p-3">
        <div className="absolute inset-x-6 top-10 h-[340px] rounded-xl bg-primary-soft" />
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IdeaMapCardDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OneCard: Story = {
  args: { notes: ideaMapCardDeckNotes.slice(0, 1) },
};

export const Disabled: Story = { args: { disabled: true } };
