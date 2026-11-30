import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SecurityView } from "./security-view";

const meta = {
  title: "Security/SecurityView",
  component: SecurityView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SecurityView>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
