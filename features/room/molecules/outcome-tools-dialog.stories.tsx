import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { OutcomeToolsDialog } from "./outcome-tools-dialog";

const meta = {
  title: "Room/OutcomeToolsDialog",
  component: OutcomeToolsDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    children: (
      <p className="text-base">
        ここに成果の画面と同じ、次の一歩と調査の道具が入る。
      </p>
    ),
  },
} satisfies Meta<typeof OutcomeToolsDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 台紙の中の札から開いたところ。中身は呼ぶ側が成果の画面と同じ部品を渡す。 */
export const Open: Story = {};
