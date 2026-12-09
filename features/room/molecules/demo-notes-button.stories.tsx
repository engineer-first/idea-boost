import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { DemoNotesButton } from "./demo-notes-button";

const meta = {
  title: "Room/DemoNotesButton",
  component: DemoNotesButton,
  args: { added: [], disabled: false, onAdd: fn() },
  decorators: [
    (Story) => (
      // カードはボタンの上に開くので、上に場所を空けて置く。
      <div className="flex min-h-80 items-end justify-center p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DemoNotesButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "デモの付箋" }));
    await userEvent.click(
      await canvas.findByRole("button", { name: /学生ハッカソン/ }),
    );
    await expect(args.onAdd).toHaveBeenCalledWith("hackathon");
  },
};

export const OneAdded: Story = {
  args: { added: ["hackathon"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "デモの付箋" }));
    await expect(
      await canvas.findByRole("button", { name: /学生ハッカソン/ }),
    ).toBeDisabled();
  },
};

export const Phone: Story = {
  ...Open,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// 切断中・タイマーが止まっている間は押せない（破線枠）。
export const Disabled: Story = { args: { disabled: true } };
