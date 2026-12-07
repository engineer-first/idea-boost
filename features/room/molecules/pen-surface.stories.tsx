import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import type { BoardStroke } from "@/contracts/board-stroke";
import { buildStroke } from "@/contracts/board-stroke.fixture";
import { BoardStrokes } from "./board-strokes";
import { PenSurface, type PenSurfaceProps } from "./pen-surface";

const ME = "11111111-1111-4111-8111-111111111111";

// 描くと手元の線が出て、離すと板の線になる。消しゴムでは当たった線が消える。
function Playground(props: Pick<PenSurfaceProps, "erasing" | "disabled">) {
  const [strokes, setStrokes] = useState<BoardStroke[]>([
    buildStroke({ id: "seed", points: [40, 60, 300, 60] }),
  ]);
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
        color="red"
        width={4}
        strokes={strokes}
        onCommit={(points) =>
          setStrokes((current) => [
            ...current,
            buildStroke({
              id: crypto.randomUUID(),
              authorId: ME,
              color: "red",
              points,
            }),
          ])
        }
        onErase={(id) =>
          setStrokes((current) => current.filter((stroke) => stroke.id !== id))
        }
      />
    </div>
  );
}

const meta = {
  title: "Room/PenSurface",
  component: Playground,
  args: { erasing: false, disabled: false },
} satisfies Meta<typeof Playground>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Draw: Story = { name: "描く" };
export const Erase: Story = { name: "消しゴム", args: { erasing: true } };
// つながっていない間は描けない（カーソルで分かる）。
export const Disabled: Story = { name: "描けない", args: { disabled: true } };
