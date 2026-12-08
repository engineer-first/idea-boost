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
// ホームで「投票だけで決める」を選び、テーマを書きかけてから来たとき。
export const FromQuickWithTheme: Story = {
  args: { base: "quick", initialName: "文化祭の出し物を決める" },
};
