import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { NOTE_WIDTH } from "@/contracts/board";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  BoardBranchLines,
  BoardBranchToggles,
  BranchGrowHandle,
  type BranchNote,
} from "./board-branches";
import {
  branchesFixture,
  branchNoteLabels,
  branchNotesFixture,
} from "./board-branches.fixture";

// 盤面の層に置く部品なので、付箋の代わりに同じ位置・大きさの枠を並べて見せる。
function Frame({
  notes,
  children,
}: {
  notes: readonly BranchNote[];
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        position: "relative",
        width: 3 * NOTE_WIDTH + 200,
        height: 420,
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
            width: note.width,
            height: note.height,
            padding: 8,
            background: NOTE_COLOR_STYLES.yellow.backgroundColor,
            borderRadius: 4,
          }}
        >
          {branchNoteLabels[note.id]}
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
    notes: branchNotesFixture,
    branches: branchesFixture,
    collapsed: new Set<string>(),
    onToggle: fn(),
  },
  render: (args) => (
    <Frame notes={args.notes}>
      <BoardBranchLines notes={args.notes} branches={args.branches} />
      <BoardBranchToggles {...args} />
    </Frame>
  ),
} satisfies Meta<typeof BoardBranchToggles>;
export default meta;
type Story = StoryObj<typeof meta>;

// 親の右から子の左へ線を引き、子のある付箋の右にたたむボタンを出す。
export const Open: Story = {
  name: "広げている",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const [toggle] = canvas.getAllByRole("button", { name: "枝をたたむ" });
    await userEvent.click(toggle);
    await expect(args.onToggle).toHaveBeenCalledWith("root");
  },
};

// たたむと子孫の付箋と線を隠し、隠れた枚数を出す。
export const Collapsed: Story = {
  name: "たたんでいる",
  args: {
    notes: branchNotesFixture.slice(0, 1),
    collapsed: new Set(["root"]),
  },
};

// ふきだし型は本文で幅が変わるので、描いている幅の右端に付ける。
export const Bubble: Story = {
  name: "ふきだし型（幅が狭い）",
  args: {
    notes: branchNotesFixture.map((note) => ({
      ...note,
      width: 96,
      height: 56,
    })),
  },
};

// マインドマップでは、真ん中から出る枝ごとに色を変え、その先の枝は同じ色を受け継ぐ。
export const MindMapColors: Story = {
  name: "マインドマップの枝の色",
  render: (args) => (
    <Frame notes={args.notes}>
      <BoardBranchLines notes={args.notes} branches={args.branches} colorful />
      <BoardBranchToggles {...args} />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const lines = canvasElement.querySelectorAll<SVGPathElement>(
      '[data-testid="board-branch"]',
    );
    await expect([...lines].map((line) => line.dataset.branchColor)).toEqual([
      "1",
      "2",
      "1",
    ]);
  },
};

// 付箋の右端の＋。選んだ付箋（親）には見え、ほかの付箋は指したときだけ出る。
// 子のある付箋では、たたむボタンと押せる範囲が重ならないよう、その下に置く。
export const GrowHandles: Story = {
  name: "子を足す＋",
  render: (args) => {
    const parents = new Set(args.branches.map((branch) => branch.parentId));
    return (
      <div
        style={{
          position: "relative",
          width: 3 * NOTE_WIDTH + 200,
          height: 420,
          background: "var(--ib-color-canvas)",
        }}
      >
        <BoardBranchLines notes={args.notes} branches={args.branches} />
        {args.notes.map((note) => (
          <div
            key={note.id}
            data-branch-host=""
            style={{
              position: "absolute",
              left: note.x,
              top: note.y,
              width: note.width,
              height: note.height,
              padding: 8,
              background: NOTE_COLOR_STYLES.yellow.backgroundColor,
              borderRadius: 4,
            }}
          >
            {branchNoteLabels[note.id]}
            <BranchGrowHandle
              hasChildren={parents.has(note.id)}
              visible={note.id === "root"}
              onGrow={args.onToggle.bind(null, note.id)}
            />
          </div>
        ))}
        <BoardBranchToggles {...args} />
      </div>
    );
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    // 見えている＋は選んだ付箋の 1 つだけ。指していない付箋の＋は読み上げにも出さない。
    const [grow] = canvas.getAllByRole("button", { name: "枝を伸ばす" });
    await userEvent.click(grow);
    await expect(args.onToggle).toHaveBeenCalledWith("root");
  },
};
