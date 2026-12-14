import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import type { NoteStyle } from "@/contracts/note-style";
import { NoteStylePicker } from "./note-style-picker";

const meta = {
  title: "Room/NoteStylePicker",
  component: NoteStylePicker,
  args: { value: "sticky", onChange: fn() },
  decorators: [
    (Story) => (
      <div style={{ width: 520, padding: 16 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NoteStylePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

// 付箋型を選んでいるところ。見本は盤面と同じ付箋で、文の長さによらず同じ大きさ。
export const Sticky: Story = { name: "付箋を選んでいる" };

// ふきだし型を選んでいるところ。文の長さで幅が変わる。
export const Bubble: Story = {
  name: "ふきだしを選んでいる",
  args: { value: "bubble" },
};

// 見本を押す・矢印キーで選べる。
export const Choose: Story = {
  name: "押して選ぶ",
  render: function Render(args) {
    const [value, setValue] = useState<NoteStyle>(args.value);
    return (
      <NoteStylePicker
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: "ふきだし" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("bubble");
    await userEvent.keyboard("{ArrowUp}");
    await expect(canvas.getByRole("radio", { name: "付箋" })).toBeChecked();
  },
};

// つながっていない間などは選べない。選んでいる方は太字とチェックで分かる。
export const Disabled: Story = {
  name: "選べない",
  args: { value: "bubble", disabled: true },
};

// スマホ縦の幅。見本は縦に並べたまま、枠の幅に合わせて縮める。
export const Phone: Story = {
  name: "スマホ縦",
  decorators: [
    (Story) => (
      <div style={{ width: 358 }}>
        <Story />
      </div>
    ),
  ],
};
