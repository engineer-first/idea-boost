import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { RoomConnectionNoticeView } from "./room-connection-notice-view";

const meta = {
  title: "Room/RoomConnectionNoticeView",
  component: RoomConnectionNoticeView,
  args: {
    status: "auth-required",
    returnHref: "/rooms/11111111-1111-4111-8111-111111111111",
  },
} satisfies Meta<typeof RoomConnectionNoticeView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AuthRequired: Story = {};
const card = {
  look: "card",
  className:
    "board-hud flex min-h-12 w-max max-w-full items-center gap-3 rounded-2xl bg-background px-4 py-3 shadow-tool",
} as const;
/** 盤面の上に浮かべる札。待っている間と、止まったとき。 */
export const CardReconnecting: Story = {
  args: { ...card, status: "reconnecting" },
};
export const CardAuthRequired: Story = { args: card };
export const CardUnavailable: Story = {
  args: { ...card, status: "unavailable" },
};
