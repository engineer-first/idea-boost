import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { AiWaitStatus } from "./ai-wait-status";

const meta = {
  title: "Room/AiWaitStatus",
  component: AiWaitStatus,
  args: {
    stages: [
      "選んだ準備物と、チームで決めたことを AI に渡しました",
      "AI が制作依頼文を書いています",
      "まだ書いています。このまま待ってください",
    ],
  },
} satisfies Meta<typeof AiWaitStatus>;
export default meta;
type Story = StoryObj<typeof meta>;

// 最初の文から始め、4 秒・8 秒と間を空けて次の文へ切り替え、最後の文で止まる。
export const Default: Story = {
  name: "待っている間",
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "AI に渡しました",
    );
  },
};

// 1 つだけなら切り替えない。
export const SingleStage: Story = {
  name: "文が 1 つ",
  args: { stages: ["AI が書いています"] },
};
