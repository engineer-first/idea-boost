import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import { fitStepMinutes } from "../logic/fit-step-minutes";
import { roomSetupOf } from "../logic/room-setup";
import { RoomSetupBuilder } from "./room-setup-builder";

const meta = {
  title: "Room/RoomSetupBuilder",
  component: RoomSetupBuilder,
  parameters: { layout: "padded" },
  args: { name: "setup", initial: DEFAULT_ROOM_SETUP },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 680 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RoomSetupBuilder>;
export default meta;
type Story = StoryObj<typeof meta>;

// 課題からアイデアまでをもとに組み立てる（ホームで何も選ばずに「自分でカスタム」へ来たとき）。
export const FromThorough: Story = {};
// ホームで「投票だけで決める」を選んでから来たとき。
export const FromQuick: Story = { args: { initial: roomSetupOf("quick") } };
export const FromIdeasOnly: Story = {
  args: { initial: roomSetupOf("ideas-only") },
};
export const FromFreeBoard: Story = {
  args: { initial: roomSetupOf("free-board") },
};
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 358 }}>
        <Story />
      </div>
    ),
  ],
};

// 「全体の時間を合わせる」で 30 分にそろえたところ。
export const FittedTo30: Story = {
  args: {
    initial: {
      ...DEFAULT_ROOM_SETUP,
      stepMinutes: fitStepMinutes(DEFAULT_ROOM_SETUP, 30),
    },
  },
};
