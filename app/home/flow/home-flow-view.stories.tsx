import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, within } from "storybook/test";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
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
// ホームの「残した流れ」から来たとき。どれをもとにしているかと、その流れを消す操作を出す。
export const FromSavedFlow: Story = {
  args: {
    savedFlow: {
      id: "22222222-2222-4222-8222-222222222222",
      name: "定例の30分",
      setup: { ...DEFAULT_ROOM_SETUP, skippedSteps: ["1-3", "1-4"] },
      createdAt: 1,
    },
  },
};
// 残した流れから来て、スマホ幅で消す確認を開いたとき。
export const FromSavedFlowNarrow: Story = {
  args: FromSavedFlow.args,
  parameters: { viewport: { defaultViewport: "mobile1" } },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "この流れを消す" }),
    );
    await body.findByRole("alertdialog");
  },
};
// 残した流れが消されていた・読めなかったとき。
export const SavedFlowMissing: Story = { args: { savedFlowMissing: true } };
