import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  LONG_NOTE_COMMENTS_FIXTURE,
  NOTE_COMMENTS_FIXTURE,
} from "./note-comment.fixture";
import { NoteCommentThread } from "./note-comment-thread";

// 付箋のコメントの中身。書いた順に本文だけを並べ、誰が書いたかは出さない。
const meta = {
  title: "Room/NoteCommentThread",
  component: NoteCommentThread,
  args: {
    comments: NOTE_COMMENTS_FIXTURE,
    canWrite: true,
    onAdd: fn(),
    onDelete: fn(),
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="flex max-h-88 w-72 flex-col rounded-lg border border-border bg-card p-2 shadow-tool">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof NoteCommentThread>;

export default meta;
type Story = StoryObj<typeof meta>;

// 自分のコメント（2 件目）にだけ消すボタンが付く。
export const Default: Story = {};

// まだ 1 件も無い付箋。コメントの道具で付箋を押した直後の形。
export const Empty: Story = { args: { comments: [] } };

// つながっていない間・書けない所では読むだけ。
export const ReadOnly: Story = { args: { canWrite: false } };

// 多いときは欄の中でスクロールし、書く欄は下に残る。
export const Long: Story = { args: { comments: LONG_NOTE_COMMENTS_FIXTURE } };
