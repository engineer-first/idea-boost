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

export const Seeking: Story = {
  name: "意味の近い付箋を探している",
  args: { seeking: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "電源");
    await expect(
      await canvas.findByTestId("note-search-seeking"),
    ).toBeVisible();
    await expect(canvas.queryByText("なし")).toBeNull();
  },
};

export const Near: Story = {
  name: "意味の近い付箋が見つかった",
  args: { near: true, position: 1, count: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "電源");
    await expect(await canvas.findByText("近い付箋")).toBeVisible();
    await expect(canvas.getByText("1/3")).toBeVisible();
  },
};

export const Phone: Story = {
  name: "スマホ縦",
  args: { ...Hits.args, phone: true },
  globals: { viewport: { value: "mobile2" } },
  play: Hits.play,
};

export const PhoneNear: Story = {
  name: "スマホ縦で意味の近い付箋が見つかった",
  args: { ...Near.args, phone: true },
  globals: { viewport: { value: "mobile2" } },
  play: Near.play,
};

export const ReturnHome: Story = {
  name: "元の場所",
  render: () => <NoteSearchReturnButton onClick={fn()} />,
};
