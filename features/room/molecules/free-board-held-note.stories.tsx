import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { FreeBoardHeldNote } from "./free-board-held-note";

// 書く欄のすぐ上に出る、書いたばかりの付箋。触らなければ約 3 秒で板へ入る（残りの時間は出さない）。
const meta = {
  title: "Room/FreeBoardHeldNote",
  component: FreeBoardHeldNote,
  args: {
    noteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    content: "駅前で朝市を開く",
    color: "yellow",
    paused: false,
    disabled: false,
    onGrab: fn(),
    onDrop: fn(() => true),
    onCancel: fn(),
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-48 items-end justify-center bg-canvas p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FreeBoardHeldNote>;
export default meta;
type Story = StoryObj<typeof meta>;

// 書いた直後。
export const Default: Story = { name: "書いた直後" };

// 掴んでいる間。時間は止まる。
export const Paused: Story = { name: "掴んでいる間", args: { paused: true } };

// つながっていない間。掴めないが、時間が来ればアプリが板へ入れる。
export const Disabled: Story = {
  name: "つながっていない",
  args: { disabled: true },
};

// 長い文は 4 行で切る（スマホ幅は 3 行）。
export const LongText: Story = {
  name: "長い文",
  args: {
    content:
      "商店街の空き店舗を週末だけ借りて、地元の高校生が考えたお店を開けるようにする。売り上げは次の企画に回す。",
  },
};

// 作者色の地の上でも、文字が読めるか見る。
export const Colors: Story = {
  name: "作者色",
  render: (args) => (
    <div className="flex flex-wrap gap-4">
      {(["blue", "pink", "green", "purple", "slate", "zinc"] as const).map(
        (color) => (
          <FreeBoardHeldNote key={color} {...args} color={color} />
        ),
      )}
    </div>
  ),
};

// ふきだし型の部屋。板と同じふきだしの形で、文字の長さに合わせて大きさが変わる。
export const Bubble: Story = {
  name: "ふきだし",
  args: { shape: "bubble" },
  render: (args) => (
    <div className="flex flex-col items-end gap-3">
      {["あ", "短い案", "駅前で朝市を開く", args.content].map((content, i) => (
        <FreeBoardHeldNote
          key={content}
          {...args}
          noteId={`${args.noteId}-${i}`}
          content={content}
        />
      ))}
    </div>
  ),
};

// スマホ縦（390px）。付箋は一回り小さくなる。
export const Mobile: Story = {
  name: "スマホ縦",
  parameters: { viewport: { defaultViewport: "mobile1" } },
  decorators: [
    (Story) => (
      <div className="flex w-[390px] items-end justify-center bg-canvas p-4">
        <Story />
      </div>
    ),
  ],
};
