import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HomeFlowView } from "./home-flow-view";

const meta = {
  title: "Home/HomeFlowView",
  component: HomeFlowView,
  parameters: { layout: "fullscreen" },
  args: {
    currentUserId: "11111111-1111-4111-8111-111111111111",
    base: "thorough",
  },
  decorators: [
    (Story) => (
      <div style={{ height: "100vh", display: "flex" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HomeFlowView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
// ホームで「投票だけで決める」を選んでから来たとき。
export const FromQuick: Story = { args: { base: "quick" } };
// スマホ幅。1 列で、組み立てる欄の後ろの作るボタンまで画面ごと送る。
export const Narrow: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
