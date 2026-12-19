import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { SharingReactionChoices } from "./sharing-reaction-choices";

const meta = {
  title: "Room/SharingReactionChoices",
  component: SharingReactionChoices,
  args: { disabled: false, onSendReaction: fn(), large: true },
  decorators: [
    (Story) => (
      <div className="flex w-max gap-0.5 p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SharingReactionChoices>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
