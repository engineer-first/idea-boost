import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PrdSlashMenu, type PrdSlashMenuItem } from "./prd-slash-menu";
import { prdSlashMenuItemsFixture } from "./prd-slash-menu.fixture";

const meta = {
  title: "Room/PrdSlashMenu",
  component: PrdSlashMenu,
  decorators: [
    (Story) => (
      <div className="relative h-96 max-w-xl p-6">
        <Story />
      </div>
    ),
  ],
  args: {
    id: "prd-slash",
    items: prdSlashMenuItemsFixture(),
    active: 0,
    onPick: () => {},
    onHover: () => {},
    style: { top: 8, left: 0 },
  },
} satisfies Meta<typeof PrdSlashMenu>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 「/」を打った直後。書式と、このルームで決めたことを並べる。 */
export const Default: Story = {};
/** 「/かだい」と打って絞った後。入る文の先頭も見せる。 */
export const Filtered: Story = {
  args: {
    items: prdSlashMenuItemsFixture().filter(
      (item: PrdSlashMenuItem) => item.id === "issue",
    ),
  },
};
/** 下の方の項目を選んでいるとき。一覧の中で選んだ項目まで送る。 */
export const ActiveRoomItem: Story = {
  args: { active: 10 },
};
