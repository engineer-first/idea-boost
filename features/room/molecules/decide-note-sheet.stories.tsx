import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { DecideNoteSheet } from "./decide-note-sheet";

const meta = {
  title: "Room/DecideNoteSheet",
  component: DecideNoteSheet,
  parameters: { layout: "fullscreen" },
  args: {
    phaseNumber: 1,
    votePhase: 1,
    note: {
      color: "yellow",
      content: "空きコマに一緒に勉強する仲間が見つからない",
      subjectiveCount: 3,
      objectiveCount: 1,
    },
    disabled: false,
    onDecide: fn(),
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DecideNoteSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Phase1: Story = {};

export const IdeaWithoutVotes: Story = {
  args: {
    phaseNumber: 3,
    votePhase: 3,
    note: {
      color: "green",
      content: "科目別の匿名質問箱",
      subjectiveCount: 0,
      objectiveCount: 0,
    },
  },
};

export const Disconnected: Story = { args: { disabled: true } };
