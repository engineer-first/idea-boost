import { act, fireEvent, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { useAdditionalWriting } from "./use-additional-writing";

function setup() {
  document.body.innerHTML =
    '<i id="outside"></i><div data-testid="board-frame"><i id="board"></i><div id="panel"><i id="entry"></i></div></div>';
  const find = (id: string) => document.getElementById(id) as HTMLElement;
  const panelRef = { current: find("panel") };
  const { result, rerender } = renderHook(
    ({ phase }: { phase: RoomPhase }) =>
      useAdditionalWriting({ phase, isAdditionalWriting: true, panelRef }),
    { initialProps: { phase: buildPhaseStep(1, 1) as RoomPhase } },
  );
  return {
    result,
    find,
    press: (id: string) => fireEvent.pointerDown(find(id)),
    goTo: (phase: RoomPhase) => rerender({ phase }),
  };
}

it("開いた書く欄は、盤面を押すとたたむ。その押下は盤面へ渡さない", () => {
  const { result, find, press } = setup();
  const onBoardPointerDown = vi.fn();
  find("board").addEventListener("pointerdown", onBoardPointerDown);
  expect(result.current.collapsed).toBe(true);

  act(() => result.current.setExpanded(true));
  press("entry");
  press("outside");
  expect(result.current.collapsed).toBe(false);

  press("board");
  expect(result.current.collapsed).toBe(true);
  expect(onBoardPointerDown).not.toHaveBeenCalled();

  press("board");
  expect(onBoardPointerDown).toHaveBeenCalledOnce();
});

it("次のフェーズの書き足しは、たたんだ所から始め、読んでいた付箋も閉じる", () => {
  const { result, goTo } = setup();
  act(() => {
    result.current.setExpanded(true);
    result.current.setPreviewNoteId("note");
  });

  goTo(buildPhaseStep(1, 2));
  expect(result.current.collapsed).toBe(true);
  expect(result.current.previewNoteId).toBeNull();
});

it("共有のステップでは、書き足しの欄を出さない", () => {
  const { result, goTo } = setup();
  goTo(buildPhaseStep(2, 1));
  expect(result.current.active).toBe(false);
  expect(result.current.collapsed).toBe(false);
});
