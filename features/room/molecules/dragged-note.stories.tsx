import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getNoteHeight } from "@/contracts/board";
import { buildNote } from "@/contracts/room-protocol.fixture";
import {
  getIdeaMapWorldLayout,
  IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
} from "../logic/idea-value-feasibility-map";
import { PrivateNoteDragPreview, SharedNoteGhost } from "./dragged-note";

// 運んでいる途中の付箋。盤面の上の影と、一覧から運ぶマイ付箋。
const meta = {
  title: "Room/DraggedNote",
  component: SharedNoteGhost,
  parameters: { layout: "fullscreen" },
  args: {
    ghost: {
      note: buildNote({ id: "ghost", content: "運んでいる付箋" }),
      x: 80,
      y: 60,
    },
  },
  decorators: [
    (Story) => (
      <div className="relative h-[480px] bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SharedNoteGhost>;

export default meta;
type Story = StoryObj<typeof meta>;

const LONG = buildNote({
  id: "long",
  content: "背景と仮説を共有して、検証の方法と結果を考えます。".repeat(8),
});

const LONG_HEIGHT = getNoteHeight(LONG.content, LONG.fontSize);

export const OnBoard: Story = {};
/** 2 軸マップでは高さを打ち切り、入らない行を「…」で省く。 */
export const OnMap: Story = {
  args: {
    ghost: { note: LONG, x: 25, y: 80 },
    map: { plane: getIdeaMapWorldLayout(0).plane, zoom: 1 },
  },
};
/** 一覧の上にある間は、一覧の付箋と同じ大きさ。 */
export const PrivateNoteFromList: Story = {
  render: () => (
    <PrivateNoteDragPreview
      preview={{ note: LONG, left: 80, top: 60, width: 200, height: 150 }}
    />
  ),
};
/** ボードの上に来たら、置いた後と同じ形になる。 */
export const PrivateNoteOverBoard: Story = {
  render: () => (
    <PrivateNoteDragPreview
      preview={{
        note: LONG,
        left: 80,
        top: 60,
        width: 150,
        height: LONG_HEIGHT * 0.75,
        boardZoom: 0.75,
        unscaledNoteHeight: LONG_HEIGHT,
      }}
    />
  ),
};
/** 2 軸マップの上では、マップの付箋と同じく高さを打ち切って省く。 */
export const PrivateNoteOverMap: Story = {
  render: () => (
    <PrivateNoteDragPreview
      preview={{
        note: LONG,
        left: 80,
        top: 60,
        width: 150,
        height: IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT * 0.75,
        noteDisplayScale: 0.75,
        unscaledNoteHeight: IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
      }}
    />
  ),
};
