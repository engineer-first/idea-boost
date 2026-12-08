import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";
import { NOTE_WIDTH } from "@/contracts/board";
import { BoardBranchLines, BoardBranchToggles } from "./board-branches";

const notes = [
  { id: "root", x: 16, y: 120, content: "文化祭の出し物", fontSize: 16 },
  { id: "a", x: 16 + NOTE_WIDTH + 72, y: 16, content: "食べ物", fontSize: 16 },
  { id: "b", x: 16 + NOTE_WIDTH + 72, y: 224, content: "展示", fontSize: 16 },
];
const branches = [
  { parentId: "root", childId: "a" },
  { parentId: "root", childId: "b" },
];

// 盤面の層に置く部品なので、付箋の代わりに同じ大きさの枠を並べて見せる。
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        position: "relative",
        width: 2 * NOTE_WIDTH + 140,
        height: 440,
        background: "var(--ib-color-canvas)",
      }}
    >
      {notes.map((note) => (
        <div
          key={note.id}
          style={{
            position: "absolute",
            left: note.x,
            top: note.y,
            width: NOTE_WIDTH,
            height: 200,
            padding: 8,
            background: "#fff3a6",
            borderRadius: 4,
          }}
        >
          {note.content}
        </div>
      ))}
      {children}
    </div>
  );
}

const meta = {
  title: "Room/BoardBranches",
  component: BoardBranchToggles,
  args: {
    notes,
    branches,
    collapsed: new Set<string>(),
    onToggle: fn(),
  },
  render: (args) => (
    <Frame>
      <BoardBranchLines notes={args.notes} branches={args.branches} />
      <BoardBranchToggles {...args} />
    </Frame>
  ),
} satisfies Meta<typeof BoardBranchToggles>;
export default meta;
type Story = StoryObj<typeof meta>;

// 親の右から子の左へ線を引き、親の右にたたむボタンを出す。
export const Open: Story = {
  name: "広げている",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("button", { name: "枝をたたむ" });
    await expect(toggle).toBeVisible();
    toggle.click();
    await expect(args.onToggle).toHaveBeenCalledWith("root");
  },
};

// たたむと子の付箋と線を隠し、隠れた枚数を出す（ここでは子の枠も残して位置だけ見せる）。
export const Collapsed: Story = {
  name: "たたんでいる",
  args: { notes: notes.slice(0, 1), collapsed: new Set(["root"]) },
};
