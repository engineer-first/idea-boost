import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OpeningBoardView } from "./opening-board-view";

const meta = {
  title: "RoomLifecycle/OpeningBoardView",
  component: OpeningBoardView,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof OpeningBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果を開いてから盤面に入るまで。 */
export const Default: Story = {};

/** アプリの上の帯があるページ（成果のページ）でも、帯ごと覆って盤面の地だけを見せる。 */
export const OverAppHeader: Story = {
  render: () => (
    <div className="flex h-dvh flex-col">
      <header
        data-testid="story-app-header"
        className="sticky top-0 z-50 border-b border-border bg-background px-4 py-3"
      >
        Idea Boost
      </header>
      <OpeningBoardView />
    </div>
  ),
};
