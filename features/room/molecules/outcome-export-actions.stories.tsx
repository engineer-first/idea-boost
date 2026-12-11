import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { OutcomeExportActions } from "./outcome-export-actions";

const meta = {
  title: "Room/OutcomeExportActions",
  component: OutcomeExportActions,
  args: {
    outcome: {
      issue: "雨の日に、駅まで濡れずに歩ける道が分からない",
      hmw: "どうすれば、雨の日に濡れずに駅まで歩けるだろう？",
      idea: "駅までの屋根マップ",
    },
    onExportSuccess: fn(),
    onExportFailure: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-[360px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OutcomeExportActions>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果の画面：横に並べる。 */
export const Row: Story = {};

/** 盤面から開く欄：縦に積む。 */
export const Column: Story = { args: { layout: "column" } };
