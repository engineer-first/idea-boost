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
export const Default: Story = { name: "戻ってきた盤面" };

export const WithPanel: Story = {
  name: "依頼文の欄を開いたまま",
  args: { panelOpen: true },
};

export const Phone: Story = {
  name: "スマホ縦",
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "mobile1" },
  },
};
