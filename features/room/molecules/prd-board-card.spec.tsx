import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PrdBoardCard, type PrdBoardCardProps } from "./prd-board-card";

function setup(overrides: Partial<PrdBoardCardProps> = {}) {
  const props = {
    x: 100,
    y: 200,
    sections: [],
    getZoom: () => 2,
    onMove: vi.fn(),
    onOpen: vi.fn(),
    ...overrides,
  } satisfies PrdBoardCardProps;
  render(<PrdBoardCard {...props} />);
  return {
    props,
    handle: screen.getByRole("button", { name: "PRD の札を動かす" }),
  };
}

describe("PrdBoardCard", () => {
  it("つまみを引きずると、拡大率で割った量だけ動かして送る", () => {
    const { props, handle } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).toHaveBeenCalledWith(150, 220);
  });

  it("少し押しただけでは動かさない", () => {
    const { props, handle } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 12, clientY: 11 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("触れないときは引きずっても動かさない", () => {
    const { props, handle } = setup({ disabled: true });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("「全画面で開く」で開く", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "全画面で開く" }));
    expect(props.onOpen).toHaveBeenCalledTimes(1);
  });
});
