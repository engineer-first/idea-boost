import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { BoardGroupingSample } from "./board-grouping-sample";

const meta = {
  title: "Room/BoardGroupingSample",
  component: BoardGroupingSample,
  args: { status: "play", label: "寄せるだけで、グループになる" },
  decorators: [
    (Story) => (
      <div style={{ width: 640 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardGroupingSample>;
export default meta;
type Story = StoryObj<typeof meta>;

// 寄せると枠が付き、数秒で最初へ戻る。
export const Playing: Story = { name: "繰り返す" };
// 動きを減らす設定では、まとまった形で止まる。
export const Still: Story = { name: "止まった絵", args: { status: "still" } };
