import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NOTE_WIDTH } from "@/contracts/board";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  LONG_NOTE_COMMENTS_FIXTURE,
  NOTE_COMMENTS_FIXTURE,
} from "./note-comment.fixture";
import { NoteCommentPopover } from "./note-comment-popover";

// 付箋のコメントを付箋の横に浮かせて出す（PC・タブレット）。付箋の代わりに同じ幅の紙を置く。
const meta = {
  title: "Room/NoteCommentPopover",
  component: NoteCommentPopover,
  parameters: { layout: "fullscreen" },
  args: {
    noteHeight: 120,
    comments: NOTE_COMMENTS_FIXTURE,
    canWrite: true,
    onAdd: fn(),
    onDelete: fn(),
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="h-[520px] bg-canvas p-10">
          <div
            className="relative rounded-note p-2 text-sm"
            style={{
              width: NOTE_WIDTH,
              height: 120,
              backgroundColor: NOTE_COLOR_STYLES.yellow.backgroundColor,
              color: NOTE_COLOR_STYLES.yellow.foregroundColor,
            }}
          >
            通学の電車で座れない
            <Story />
          </div>
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof NoteCommentPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { comments: [], autoFocus: true } };
export const ReadOnly: Story = { args: { canWrite: false } };
export const Long: Story = { args: { comments: LONG_NOTE_COMMENTS_FIXTURE } };
