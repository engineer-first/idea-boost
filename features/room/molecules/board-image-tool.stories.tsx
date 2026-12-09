import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BoardImageTool } from "./board-image-tool";

const meta = {
  title: "Room/BoardImageTool",
  component: BoardImageTool,
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="inline-flex rounded-xl border border-border bg-background p-1 shadow-tool">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
  args: {
    buttonClassName: "size-11",
    side: "right",
    pending: 0,
    notice: null,
    onFiles: fn(),
    onDismissNotice: fn(),
  },
} satisfies Meta<typeof BoardImageTool>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = { name: "ふだん" };

// 送っている間はボタンの中でくるくる回す。
export const Uploading: Story = {
  name: "置いている途中",
  args: { pending: 2 },
};

// 置けなかった理由はボタンの横に出し、閉じるまで残す（トーストは出さない）。
export const LimitNotice: Story = {
  name: "上限で置けない",
  args: { notice: "limit" },
};

export const FormatNotice: Story = {
  name: "形式で置けない",
  args: { notice: "format", side: "top" },
};

// 置けなかった失敗は、危険の色で知らせる。
export const FailedNotice: Story = {
  name: "置けなかった",
  args: { notice: "failed" },
};
