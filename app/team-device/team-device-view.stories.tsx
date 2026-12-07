import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TeamDeviceView } from "./team-device-view";

const meta = {
  title: "App/TeamDeviceView",
  component: TeamDeviceView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col overflow-hidden">
        <Story />
      </div>
    ),
  ],
  args: { status: "on" },
} satisfies Meta<typeof TeamDeviceView>;

export default meta;
type Story = StoryObj<typeof TeamDeviceView>;

export const Saving: Story = { args: { status: "saving" } };
export const Marked: Story = { args: { status: "on" } };
export const Unmarked: Story = { args: { status: "off" } };
export const NotMeasured: Story = { args: { status: "not-measured" } };
