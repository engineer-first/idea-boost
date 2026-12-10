import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { BranchDraftNote } from "./branch-draft-note";

const meta = {
  title: "Room/BranchDraftNote",
  component: BranchDraftNote,
  args: {
    color: "yellow",
    shape: "sticky",
    onConfirm: fn(() => true),
    onCancel: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ padding: 24, background: "var(--ib-color-canvas)" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BranchDraftNote>;
export default meta;
type Story = StoryObj<typeof meta>;

// 枝の先に出たばかりの書きかけ。案内の文は出さず、そのまま書ける。
export const Sticky: Story = {
  name: "付箋",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("textbox", { name: "枝の先に書く" }),
    ).toHaveFocus();
  },
};

// ふきだしの書きかけ。書くほど広がる。
export const Bubble: Story = {
  name: "ふきだし",
  args: { shape: "bubble", color: "blue" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const textbox = canvas.getByRole("textbox", { name: "枝の先に書く" });
    const before = textbox.getBoundingClientRect().width;
    await userEvent.type(textbox, "週末に友だちと海へ行く");
    await expect(textbox.getBoundingClientRect().width).toBeGreaterThan(before);
  },
};

// 長い文で折り返した付箋の書きかけ。
export const LongText: Story = {
  name: "長い文",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const textbox = canvas.getByRole("textbox", { name: "枝の先に書く" });
    await userEvent.type(
      textbox,
      "朝のうちに近くの公園まで歩いて、帰りにパン屋で朝ごはんを買う",
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onConfirm).toHaveBeenCalledWith(
      "朝のうちに近くの公園まで歩いて、帰りにパン屋で朝ごはんを買う",
      "sibling",
    );
  },
};
