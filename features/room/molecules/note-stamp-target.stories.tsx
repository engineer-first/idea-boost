import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { ReactNode } from "react";
import { fn } from "storybook/test";
import {
  AdoptTarget,
  ExcludeStampTarget,
  RunoffPickTarget,
} from "./note-stamp-target";

// 付箋の代わりの箱。当たり判定は付箋の上に重ねる前提なので、同じ大きさの箱に重ねて見せる。
function NoteBox({ children }: { children: ReactNode }) {
  return (
    <div className="p-10">
      <div className="relative size-40 rounded-md border bg-background p-3 text-sm shadow-tool">
        付箋の本文
        {children}
      </div>
    </div>
  );
}

const meta = {
  title: "Room/NoteStampTarget",
  component: ExcludeStampTarget,
  args: {
    restore: false,
    label: "除外する: 付箋の本文",
    stamp: "除外",
    disabled: false,
    onPress: fn(),
  },
  decorators: [
    (Story) => (
      <NoteBox>
        <Story />
      </NoteBox>
    ),
  ],
} satisfies Meta<typeof ExcludeStampTarget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Exclude: Story = {};
export const Restore: Story = {
  args: { restore: true, label: "除外を戻す: 付箋の本文", stamp: "戻す" },
};
export const Picked: Story = {
  render: () => (
    <RunoffPickTarget
      picked
      label="付箋の本文"
      disabled={false}
      onToggle={fn()}
    />
  ),
};
export const Unpicked: Story = {
  render: () => (
    <RunoffPickTarget
      picked={false}
      label="付箋の本文"
      disabled={false}
      onToggle={fn()}
    />
  ),
};
// 決定のはんこは付箋が描くので、ここでは見えない当たり判定だけになる。
export const Adopt: Story = {
  render: () => (
    <AdoptTarget
      label="採用する付箋: 付箋の本文"
      hidesCursor={false}
      onClick={fn()}
    />
  ),
};
