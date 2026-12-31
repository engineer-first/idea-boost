import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { PhoneNoteSearchControls } from "./phone-note-search-controls";

const meta = {
  title: "Room/PhoneNoteSearchControls",
  component: PhoneNoteSearchControls,
  args: {
    camera: { x: 0, y: 0, zoom: 0.75 },
    getArea: () => ({ left: 0, top: 0, right: 390, bottom: 520 }),
    onOpen: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[600px] w-[390px]">
        <Story />
      </div>
    ),
  ],
  globals: { viewport: { value: "mobile2" } },
} satisfies Meta<typeof PhoneNoteSearchControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "付箋を探す",
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "付箋を探す" }),
    );
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
};

export const AfterSearch: Story = {
  name: "探した後",
  args: { onReturn: fn() },
};
