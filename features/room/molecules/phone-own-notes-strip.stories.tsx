import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PhoneOwnNotesStrip } from "./phone-own-notes-strip";

// スマホ縦の自分の発表の番に、画面の下へ並べる自分の付箋（案 B）。押すか上へはらうと出る。
const meta = {
  title: "Room/PhoneOwnNotesStrip",
  component: PhoneOwnNotesStrip,
  parameters: { layout: "fullscreen" },
  args: {
    notes: [
      { id: "a", content: "迷う所を先に見る", color: "yellow" },
      { id: "b", content: "はじめの 1 分を短くする", color: "yellow" },
      { id: "c", content: "説明の動画を最初に置く", color: "yellow" },
    ],
    onPublish: fn(),
  },
  decorators: [
    (Story) => (
      <div className="flex h-[240px] w-[390px] flex-col justify-end bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PhoneOwnNotesStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnTurn: Story = {};
export const Disabled: Story = { args: { disabled: true } };
