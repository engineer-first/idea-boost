import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";
import { useBoardShapeTools } from "../logic/use-board-shape-tools";
import { useBoardShapes } from "../logic/use-board-shapes";
import type { CanvasTool } from "../logic/use-canvas-selection";
import { SAMPLE_SCREEN_SHAPES } from "../molecules/board-shape.fixture";
import {
  BoardShapeOptions,
  BoardShapePlacement,
  BoardShapes,
  SelectedShapeActions,
} from "./board-shapes";

const CAMERA = { x: 0, y: 0, zoom: 1 };

function Playground({
  initialTool,
  selectFirst = false,
}: {
  initialTool: CanvasTool;
  selectFirst?: boolean;
}) {
  const [tool, setTool] = useState(initialTool);
  const controller = useBoardShapes({
    shapes: SAMPLE_SCREEN_SHAPES,
    send: () => true,
    connected: true,
    enabled: true,
  });
  const { select } = controller;
  useEffect(() => {
    if (selectFirst) select(SAMPLE_SCREEN_SHAPES[0].id, false);
  }, [selectFirst, select]);
  const tools = useBoardShapeTools({
    board: { shapes: controller.shapes, controller },
    available: true,
    interactionTool: tool,
    locked: false,
  });
  const mode = tool === "text" ? "text" : "shape";
  const props = {
    tools,
    controller,
    live: undefined,
    camera: CAMERA,
    disabled: false,
  };
  return (
    <div className="flex flex-col items-center gap-2 p-4">
      <div className="relative h-96 w-[680px] bg-canvas">
        <SelectedShapeActions {...props} isPhone={false} />
        <BoardShapes {...props} />
        {tools.placing ? (
          <BoardShapePlacement
            {...props}
            mode={mode}
            onPlaced={() => setTool("select")}
          />
        ) : null}
      </div>
      {tools.placing ? (
        <BoardShapeOptions tools={tools} mode={mode} disabled={false} />
      ) : null}
    </div>
  );
}

const meta = {
  title: "Room/BoardShapes",
  component: Playground,
  args: { initialTool: "select" },
} satisfies Meta<typeof Playground>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Selected: Story = {
  name: "置いた図形を選んだ",
  args: { selectFirst: true },
};
export const PlaceShape: Story = {
  name: "図形を置く",
  args: { initialTool: "shape" },
};
export const PlaceText: Story = {
  name: "文字を置く",
  args: { initialTool: "text" },
};
