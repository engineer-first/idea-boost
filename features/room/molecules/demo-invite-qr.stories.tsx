import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DemoInviteQr } from "./demo-invite-qr";

const meta = {
  title: "Room/DemoInviteQr",
  component: DemoInviteQr,
  args: {
    inviteUrl: "https://example.test/invite/ABC234?from=demo",
    className: "w-72",
  },
} satisfies Meta<typeof DemoInviteQr>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
