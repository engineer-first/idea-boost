import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { BoardShape } from "@/contracts/board-shape";
import { buildTextShape } from "@/contracts/board-shape.fixture";
import { useBoardShapeTools } from "./use-board-shape-tools";
import { useBoardShapes } from "./use-board-shapes";

const label = buildTextShape();

function setup() {
  const send = vi.fn();
  const { result, rerender } = renderHook(
    ({ shapes }: { shapes: BoardShape[] }) => {
      const controller = useBoardShapes({
        shapes,
        send,
        connected: true,
        enabled: true,
      });
      return useBoardShapeTools({
        board: { shapes: controller.shapes, controller },
        available: true,
        interactionTool: "select",
        locked: false,
      });
    },
    { initialProps: { shapes: [label] as BoardShape[] } },
  );
  const commit = (text?: string) =>
    act(() => {
      const { editing, commitText } = result.current;
      if (!editing) throw new Error("欄が開いていません");
      commitText(text ?? editing.text, editing);
    });
  return { send, result, rerender, commit };
}

it("文字の欄を開いて変えずに閉じたら、その間にほかの人が直した文を残す", () => {
  const { send, result, rerender, commit } = setup();
  act(() => result.current.editText(label.id));
  rerender({ shapes: [{ ...label, text: "ほかの人の文" }] });
  commit();
  expect(send).not.toHaveBeenCalled();
  expect(result.current.editing).toBeNull();
  expect(result.current.selected).toMatchObject([{ text: "ほかの人の文" }]);
});

it("文字を直して閉じたら、直した文を送る", () => {
  const { send, result, commit } = setup();
  act(() => result.current.editText(label.id));
  commit("直した文");
  expect(send).toHaveBeenCalledWith({
    type: "shape:update",
    shapes: [expect.objectContaining({ id: label.id, text: "直した文" })],
  });
});
