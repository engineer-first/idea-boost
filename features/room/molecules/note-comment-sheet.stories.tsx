import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  LONG_NOTE_COMMENTS_FIXTURE,
  NOTE_COMMENTS_FIXTURE,
} from "./note-comment.fixture";
import { NoteCommentSheet } from "./note-comment-sheet";

// スマホ縦で、付箋のコメントを下のシートに出す。
const meta = {
  title: "Room/NoteCommentSheet",
  component: NoteCommentSheet,
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "mobile1" },
  },
  args: {
    note: { color: "yellow", content: "通学の電車で座れない" },
    comments: NOTE_COMMENTS_FIXTURE,
    canWrite: true,
    onAdd: fn(),
    onDelete: fn(),
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof NoteCommentSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { comments: [] } };
export const ReadOnly: Story = { args: { canWrite: false } };
export const Long: Story = { args: { comments: LONG_NOTE_COMMENTS_FIXTURE } };
