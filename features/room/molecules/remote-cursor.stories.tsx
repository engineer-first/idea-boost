import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { RemoteCursor } from "./remote-cursor";

const meta = {
  title: "Room/RemoteCursor",
  component: RemoteCursor,
  args: {
    cursor: {
      userId: "22222222-2222-4222-8222-222222222222",
      name: "Taro Yamada",
      color: "green",
      x: 120,
      y: 100,
      draggingNoteId: null,
      lastSeenAt: Date.now(),
    },
    isIdle: false,
  },
  decorators: [
    (Story) => (
      <div className="relative h-72 bg-slate-100">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RemoteCursor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {};

export const DraggingSharedNote: Story = {
  args: {
    cursor: {
      ...meta.args.cursor,
      draggingNoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    },
    isIdle: true,
  },
};

export const IdleLowVisibility: Story = {
  args: {
    cursor: {
      ...meta.args.cursor,
      color: "zinc",
    },
    isIdle: true,
  },
};

// 名前の長さ・文字の種類が違っても、矢印の先から札までの距離は同じ。
const NAME_SAMPLES = [
  "あ",
  "まめ",
  "とても長い名前のさんかしゃ",
  "Alexandria Montgomery-Fitzgerald",
  "🍙おにぎり🍙",
];

export const NameLengths: Story = {
  render: (args) => (
    <>
      {NAME_SAMPLES.map((name, index) => (
        <RemoteCursor
          key={name}
          {...args}
          cursor={{
            ...args.cursor,
            userId: `22222222-2222-4222-8222-22222222222${index}`,
            name,
            x: 40 + index * 200,
            y: 60,
          }}
        />
      ))}
    </>
  ),
};
