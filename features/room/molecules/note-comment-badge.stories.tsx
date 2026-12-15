import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NOTE_WIDTH } from "@/contracts/board";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { NoteCommentBadge } from "./note-comment-badge";

// 付箋の左上の角に付く、コメントの件数の印。付箋の代わりに同じ幅の紙を置いて位置を見せる。
const meta = {
  title: "Room/NoteCommentBadge",
  component: NoteCommentBadge,
  args: { count: 2, open: false, onOpen: fn() },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="bg-canvas p-10">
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
} satisfies Meta<typeof NoteCommentBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Open: Story = { args: { open: true } };
export const ManyComments: Story = { args: { count: 50 } };
// 左上の角に票の札・はんこがあるときは、左の辺の少し下へずらす。
export const Shifted: Story = { args: { shifted: true } };
