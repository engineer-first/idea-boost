import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { RoomUnconfirmedView } from "./room-unconfirmed-view";

const meta = {
  title: "RoomLifecycle/RoomUnconfirmedView",
  component: RoomUnconfirmedView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col overflow-hidden">
        <Story />
      </div>
    ),
  ],
  args: { retryHref: "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
} satisfies Meta<typeof RoomUnconfirmedView>;

export default meta;
type Story = StoryObj<typeof RoomUnconfirmedView>;

export const Default: Story = {};
