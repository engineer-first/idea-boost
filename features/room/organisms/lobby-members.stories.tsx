import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { LobbyMembers } from "./lobby-members";
import { buildLobbyMembers } from "./lobby-members.fixture";

const ME = "11111111-1111-4111-8111-111111111111";
const meta = {
  title: "Room/LobbyMembers",
  component: LobbyMembers,
  parameters: { layout: "padded" },
  args: {
    members: buildLobbyMembers(4, ME),
    currentUserId: ME,
    disabled: false,
    onEditSelf: fn(),
    onSelectMember: fn(),
    avatarChange: {
      pending: false,
      disabled: false,
      error: null,
      cycle: fn(),
    },
  },
} satisfies Meta<typeof LobbyMembers>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Four: Story = {};
export const Solo: Story = { args: { members: buildLobbyMembers(1, ME) } };
// 1 人で開始待ち。自分の AI を入れる空き席が並ぶ。
export const SoloWithAiInvite: Story = {
  args: { members: buildLobbyMembers(1, ME), onInviteAi: fn() },
};
// 自分の AI が席に入った後。
export const SoloWithAiSeat: Story = {
  args: {
    members: buildLobbyMembers(1, ME),
    aiSeats: [{ seatId: "33333333-3333-4333-8333-333333333333" }],
    onInviteAi: fn(),
  },
};
// AI が 2 つ入った後。番号で見分けて外せる。
export const SoloWithTwoAiSeats: Story = {
  args: {
    members: buildLobbyMembers(1, ME),
    aiSeats: [
      { seatId: "33333333-3333-4333-8333-333333333333" },
      { seatId: "44444444-4444-4444-8444-444444444444" },
    ],
    onInviteAi: fn(),
  },
};
export const Ten: Story = { args: { members: buildLobbyMembers(10, ME) } };
export const Twenty: Story = {
  args: {
    members: buildLobbyMembers(20, ME),
  },
};
export const Disconnected: Story = { args: { connectedUserIds: [ME] } };
export const Changing: Story = {
  args: {
    avatarChange: { ...meta.args.avatarChange, pending: true, disabled: true },
  },
};
