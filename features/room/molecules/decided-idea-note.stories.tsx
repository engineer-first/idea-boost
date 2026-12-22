import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DecidedIdeaNote } from "./decided-idea-note";

const meta = {
  title: "Room/DecidedIdeaNote",
  component: DecidedIdeaNote,
  args: {
    noteId: "decided-idea",
    children: (
      <p className="p-6 text-xl font-bold">
        空きコマに学び合う仲間と出会える勉強マッチ
      </p>
    ),
  },
  decorators: [
    (Story) => (
      <div className="w-80 p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DecidedIdeaNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
