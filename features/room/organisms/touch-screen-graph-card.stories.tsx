import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import type { GraphCard } from "@/contracts/outcome-graph";
import { graphResponseFixture } from "@/contracts/outcome-graph.fixture";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { TouchScreenGraphCard } from "./touch-screen-graph-card";

const card = graphResponseFixture().cards.find(
  (item) => item.kind === "prompt",
) as GraphCard;

const meta = {
  title: "Room/TouchScreenGraphCard",
  component: TouchScreenGraphCard,
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-canvas p-6">
        <Story />
      </div>
    ),
  ],
  args: {
    card,
    number: 3,
    selected: false,
    disabled: false,
    pickKey: `graph:${card.id}`,
    pickProps: { onClick: fn() },
    controls: {
      pages: touchPagesFixture(),
      sharedPages: () => touchPagesFixture(),
      writing: [],
      canUndo: false,
      edit: fn(() => true),
      refused: [],
      focusText: fn(),
      typeText: fn(),
      blurText: fn(),
      resolveText: fn(),
      undo: fn(),
    },
  },
} satisfies Meta<typeof TouchScreenGraphCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "盤面のカード" };
export const Selected: Story = {
  name: "選んだカード",
  args: { selected: true },
};
