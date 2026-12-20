import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { DemoThemePicker } from "./demo-theme-picker";

const meta = {
  title: "RoomLifecycle/DemoThemePicker",
  component: DemoThemePicker,
  args: { pending: false, onPick: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DemoThemePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /展示会/ }),
    );
    await expect(args.onPick).toHaveBeenCalledWith("expo");
  },
};

export const Pending: Story = { args: { pending: true } };

export const Failed: Story = {
  args: { message: "ルームを開けませんでした。もう一度お試しください。" },
};
