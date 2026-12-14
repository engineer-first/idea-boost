import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { OutcomeExportDialog } from "./outcome-export-dialog";

const meta = {
  title: "Room/OutcomeExportDialog",
  component: OutcomeExportDialog,
  args: {
    outcome: {
      issue: "雨の日に、駅まで濡れずに歩ける道が分からない",
      hmw: "どうすれば、雨の日に濡れずに駅まで歩けるだろう？",
      idea: "駅までの屋根マップ",
    },
    open: true,
    onOpenChange: fn(),
  },
} satisfies Meta<typeof OutcomeExportDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 盤面の「成果」のつまみ・「持って帰る」の札から開いたところ。 */
export const Open: Story = {};
