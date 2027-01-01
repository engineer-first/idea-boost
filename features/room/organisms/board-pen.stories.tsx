import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import type { BoardStroke } from "@/contracts/board-stroke";
import { buildStroke } from "@/contracts/board-stroke.fixture";
import { useBoardPen } from "../logic/use-board-pen";
import { BoardStrokes } from "../molecules/board-strokes";
import { BoardPenOptions, BoardPenSurface } from "./board-pen";

const ME = "11111111-1111-4111-8111-111111111111";
const SEED = [
  buildStroke({ id: "seed", authorId: ME, points: [40, 60, 300, 60] }),
];
const CAMERA = { x: 0, y: 0, zoom: 1 };

// 下の道具で持ち替えながら、描く・消す・取り消しを続けて試せる。
function Playground({ disabled }: { disabled: boolean }) {
  const [strokes, setStrokes] = useState<BoardStroke[]>(SEED);
  const [erased, setErased] = useState<BoardStroke[]>([]);
  const pen = useBoardPen({
    available: true,
    active: true,
    disconnected: disabled,
    currentUserId: ME,
    strokes,
    shapes: undefined,
    requestPen: () => true,
    onAddStroke: (draft) =>
      setStrokes((current) => [
        ...current,
        buildStroke({ ...draft, authorId: ME }),
      ]),
    onEraseStrokes: (ids) => {
      setErased((current) => [
        ...current,
        ...strokes.filter(({ id }) => ids.includes(id)),
      ]);
      setStrokes(strokes.filter(({ id }) => !ids.includes(id)));
    },
    onRestoreStrokes: (ids) => {
      setStrokes([...strokes, ...erased.filter(({ id }) => ids.includes(id))]);
      setErased(erased.filter(({ id }) => !ids.includes(id)));
    },
  });
  return (
    <div className="flex flex-col items-center gap-2 p-4">
      <div className="relative h-72 w-[480px] bg-canvas">
        <BoardStrokes strokes={strokes} />
        <BoardPenSurface
          pen={pen}
          live={undefined}
          camera={CAMERA}
          disabled={disabled}
          strokes={strokes}
          shapes={[]}
        />
      </div>
      <BoardPenOptions pen={pen} disabled={disabled} />
    </div>
  );
}

const meta = {
  title: "Room/BoardPen",
  component: Playground,
  args: { disabled: false },
} satisfies Meta<typeof Playground>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "描く・消す・取り消す" };
export const Disabled: Story = {
  name: "つながっていない間",
  args: { disabled: true },
};
