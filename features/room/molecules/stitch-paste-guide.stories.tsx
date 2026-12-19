import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { StitchPasteGuide } from "./stitch-paste-guide";

const meta = {
  title: "Room/StitchPasteGuide",
  component: StitchPasteGuide,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-dvh bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: { onDismiss: fn() },
} satisfies Meta<typeof StitchPasteGuide>;
export default meta;
type Story = StoryObj<typeof meta>;

// Stitch から戻ってきた盤面。貼るのは盤面のどこでも ⌘V で済むので、枠は案内だけ。
// スマホ縦には ⌘V で貼る操作が無いので出さない（欄の一文で「画像」へ案内する）。
export const Default: Story = { name: "戻ってきた盤面" };

export const Placing: Story = {
  name: "貼った画面を置いている",
  args: { placing: true },
};

export const WithPanel: Story = {
  name: "依頼文の欄を開いたまま",
  args: { panelOpen: true },
};
