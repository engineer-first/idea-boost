import { useState } from "react";
import type { BoardShape } from "@/contracts/board-shape";
import { sortBoardShapes } from "@/contracts/board-shape";
import { useBoardShapes } from "./use-board-shapes";

// 送った操作をそのまま受け取ったことにして、置いた・直した・消した物を手元に反映する盤面。
export function useSampleShapeBoard(
  initial: BoardShape[],
  authorId: string,
): ReturnType<typeof useBoardShapes> {
  const [shapes, setShapes] = useState(initial);
  return useBoardShapes({
    shapes,
    connected: true,
    enabled: true,
    send: (message) => {
      if (message.type === "shape:add")
        setShapes((current) =>
          sortBoardShapes([
            ...current,
            {
              ...message.shape,
              authorId,
              z: current.length + 1,
            } as BoardShape,
          ]),
        );
      if (message.type === "shape:update")
        setShapes((current) =>
          sortBoardShapes(
            current.map((shape) => {
              const next = message.shapes.find((item) => item.id === shape.id);
              return next ? ({ ...shape, ...next } as BoardShape) : shape;
            }),
          ),
        );
      if (message.type === "shape:delete")
        setShapes((current) =>
          current.filter((shape) => !message.shapeIds.includes(shape.id)),
        );
    },
  });
}
