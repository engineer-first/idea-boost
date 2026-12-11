import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fireEvent, within } from "storybook/test";
import type { BoardStroke } from "@/contracts/board-stroke";
import { buildStroke } from "@/contracts/board-stroke.fixture";
import { BoardStrokes } from "./board-strokes";
import { PenSurface, type PenSurfaceProps } from "./pen-surface";

const ME = "11111111-1111-4111-8111-111111111111";

// 描くと手元の線が出て、離すと板の線になる。消しゴムでなぞった線は薄くなり、離すと消える。
function Playground(
  props: Pick<PenSurfaceProps, "erasing" | "disabled" | "kind" | "color">,
) {
  const [strokes, setStrokes] = useState<BoardStroke[]>([
    buildStroke({ id: "seed", points: [40, 60, 300, 60] }),
    buildStroke({ id: "seed-2", color: "blue", points: [60, 120, 420, 200] }),
    buildStroke({
      id: "seed-3",
      kind: "highlighter",
      color: "yellow",
      points: [120, 40, 160, 240],
    }),
  ]);
  const { kind, color } = props;
  return (
    <div
      style={{
        position: "relative",
        width: 480,
        height: 280,
        background: "var(--ib-color-canvas)",
      }}
    >
      <BoardStrokes strokes={strokes} />
      <PenSurface
        {...props}
        camera={{ x: 0, y: 0, zoom: 1 }}
        width={4}
        strokes={strokes}
        onCommit={(points) => {
          const id = crypto.randomUUID();
          setStrokes((current) => [
            ...current,
            buildStroke({ id, authorId: ME, kind, color, points }),
          ]);
          return id;
        }}
        onErase={(ids) =>
          setStrokes((current) =>
            current.filter((stroke) => !ids.includes(stroke.id)),
          )
        }
      />
    </div>
  );
}

const meta = {
  title: "Room/PenSurface",
  component: Playground,
  args: { erasing: false, disabled: false, kind: "pen", color: "red" },
} satisfies Meta<typeof Playground>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Draw: Story = { name: "描く" };
// 蛍光ペンは太く、下の線が透ける。
export const Highlight: Story = {
  name: "蛍光ペン",
  args: { kind: "highlighter", color: "yellow" },
};
export const Erase: Story = { name: "消しゴム", args: { erasing: true } };
// 消しゴムで 3 本を縦になぞっている途中（離す前）。なぞった線が薄くなり、まだ消えていない。
export const ErasingMarked: Story = {
  name: "消しゴムでなぞっている途中",
  args: { erasing: true },
  play: async ({ canvasElement }) => {
    const surface = within(canvasElement).getByTestId("pen-surface");
    const rect = surface.getBoundingClientRect();
    const at = (x: number, y: number) => ({
      pointerId: 1,
      button: 0,
      buttons: 1,
      clientX: rect.left + x,
      clientY: rect.top + y,
    });
    fireEvent.pointerDown(surface, at(140, 20));
    fireEvent.pointerMove(surface, at(140, 260));
    await expect(
      await within(canvasElement).findByTestId("eraser-marks"),
    ).toBeInTheDocument();
  },
};
// つながっていない間は描けない（カーソルで分かる）。
export const Disabled: Story = { name: "描けない", args: { disabled: true } };
