import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { NoteSearchBar, NoteSearchReturnButton } from "./note-search-bar";

const meta = {
  title: "Room/NoteSearchBar",
  component: NoteSearchBar,
  args: {
    phone: false,
    position: 0,
    count: 0,
    onSearch: fn(() => true),
    onStep: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof NoteSearchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: "打つ前" };

export const Hits: Story = {
  name: "何枚か当たった",
  args: { position: 1, count: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "席");
    await expect(await canvas.findByText("1/3")).toBeVisible();
  },
};

export const NoHit: Story = {
  name: "当たりなし",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "ペット");
    await expect(await canvas.findByText("なし")).toBeVisible();
  },
};

export const Phone: Story = {
  name: "スマホ縦",
  args: { ...Hits.args, phone: true },
  globals: { viewport: { value: "mobile2" } },
  play: Hits.play,
};

export const ReturnHome: Story = {
  name: "元の場所",
  render: () => <NoteSearchReturnButton onClick={fn()} />,
};
