import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef, useState } from "react";
import { fn } from "storybook/test";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { boardNoteSize } from "../logic/mind-map-layout";
import { useBoardBranches } from "../logic/use-board-branches";
import { useBranchLinkDrag } from "../logic/use-branch-link-drag";
import { BranchGrowHandle } from "../molecules/board-branches";
import {
  BoardBranchesBehindNotes,
  BoardBranchesInFront,
} from "./board-branch-layer";

const CAMERA = { x: 0, y: 0, zoom: 1 };
const NO_LEFT = new Set<string>();

// 付箋の＋を押すと書きかけが出て、Enter で足せる。結び目のボタンでたためる。
function Playground({ bubble }: { bubble: boolean }) {
  const noteStyle = bubble ? "bubble" : "sticky";
  const boardRef = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState(() => [
    buildNote({ id: "root", content: "朝の過ごし方", x: 40, y: 120 }),
    buildNote({ id: "a", content: "早く起きたい", x: 300, y: 40 }),
    buildNote({ id: "b", content: "朝ごはんを抜く", x: 300, y: 220 }),
  ]);
  const [branches, setBranches] = useState([
    { parentId: "root", childId: "a" },
    { parentId: "root", childId: "b" },
  ]);
  const board = useBoardBranches({
    available: true,
    autoLayout: false,
    canGrow: true,
    disconnected: false,
    notes,
    boardNotes: notes,
    branches,
    leftBranches: NO_LEFT,
    noteStyle,
    selectionIds: [],
    heldNoteId: null,
    startNoteId: null,
    onSelect: fn(),
    onGrow: (parentId, content, onSettled) => {
      const id = crypto.randomUUID();
      const parent = notes.find((note) => note.id === parentId);
      if (!parent) return false;
      const siblings = branches.filter((b) => b.parentId === parentId).length;
      setNotes([
        ...notes,
        buildNote({
          id,
          content,
          x: parent.x + 260,
          y: parent.y + siblings * 180,
        }),
      ]);
      setBranches([...branches, { parentId, childId: id }]);
      onSettled(id);
      return true;
    },
    onPlaceNotes: fn(),
    onRevealBounds: fn(),
    onDropIntent: undefined,
    onStartHandled: fn(),
    onToolUsed: fn(),
  });
  const boxes = board.notes
    .filter((note) => !board.hiddenNoteIds.has(note.id))
    .map((note) => ({ ...note, ...boardNoteSize(note, noteStyle) }));
  const linkDrag = useBranchLinkDrag({
    notes: boxes,
    branches,
    boardScrollerRef: boardRef,
    liveCamera: undefined,
    camera: CAMERA,
    onConnect: (parentId, childId) =>
      setBranches([
        ...branches.filter((branch) => branch.childId !== childId),
        { parentId, childId },
      ]),
  });
  const layer = { board, notes: boxes, animate: false };
  return (
    <div ref={boardRef} className="relative h-[560px] w-[900px] bg-canvas">
      <BoardBranchesBehindNotes {...layer} />
      {boxes.map((note) => (
        <div
          key={note.id}
          className="absolute rounded-md border bg-background p-2 text-sm"
          style={{
            left: note.x,
            top: note.y,
            width: note.width,
            height: note.height,
          }}
        >
          {note.content}
          <BranchGrowHandle
            side="right"
            hasChildren={branches.some(({ parentId }) => parentId === note.id)}
            visible
            onGrow={() => {
              if (!linkDrag.consumeClick()) board.drafts.open("child", note.id);
            }}
            onLinkPointerDown={(event) =>
              linkDrag.start(note.id, event, "right")
            }
          />
        </div>
      ))}
      <BoardBranchesInFront
        {...layer}
        linkDrag={linkDrag}
        noteStyle={noteStyle}
        color="yellow"
      />
    </div>
  );
}

const meta = {
  title: "Room/BoardBranchLayer",
  component: Playground,
  args: { bubble: false },
} satisfies Meta<typeof Playground>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Sticky: Story = { name: "付箋" };
export const Bubble: Story = { name: "ふきだし", args: { bubble: true } };
