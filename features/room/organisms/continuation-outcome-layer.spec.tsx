import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NextStep } from "@/contracts/outcome-follow-through";
import {
  ContinuationOutcomeLayer,
  type ContinuationOutcomeLayerProps,
} from "./continuation-outcome-layer";

const steps: NextStep[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    owner: "A さん",
    action: "同じ学部の 5 人に聞く",
    due: "2026-12-20",
    status: "doing",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    owner: "B さん",
    action: "募集の文を書く",
    due: null,
    status: "planned",
  },
];

function setup(overrides: Partial<ContinuationOutcomeLayerProps> = {}) {
  const props = {
    rects: new Map([
      ["nextSteps", { x: -780, y: 488, width: 360, height: 320 }],
    ] as const),
    steps,
    getZoom: () => 2,
    onMove: vi.fn(),
    ...overrides,
  } satisfies ContinuationOutcomeLayerProps;
  render(<ContinuationOutcomeLayer {...props} />);
  return { props };
}

describe("ContinuationOutcomeLayer", () => {
  it("まとめマップの札は盤面に出さない（古い続きのルームが位置を覚えていても）", () => {
    setup({
      rects: new Map([
        ["map", { x: -900, y: 0, width: 420, height: 520 }],
        ["nextSteps", { x: -780, y: 488, width: 360, height: 320 }],
      ] as const),
    });
    expect(screen.queryByRole("region", { name: "まとめマップ" })).toBeNull();
    expect(screen.getByRole("region", { name: "次に試すこと" })).toBeVisible();
  });

  it("次に試すことを、いつ・何をするかと進み具合で並べ、担当の名前は出さない（直せない）", () => {
    setup();
    const card = screen.getByRole("region", { name: "次に試すこと" });
    const items = within(card).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("になったら、同じ学部の 5 人に聞く");
    expect(items[0]).toHaveTextContent("途中");
    expect(items[1]).toHaveTextContent("募集の文を書く");
    expect(items[1]).toHaveTextContent("まだ");
    expect(card).not.toHaveTextContent("A さん");
    expect(card).not.toHaveTextContent("B さん");
    expect(within(card).queryByRole("textbox")).toBeNull();
  });

  it("見出しを引きずると札を動かし、離した所を板の座標で送る", () => {
    const { props } = setup();
    const handle = screen.getByRole("button", {
      name: "次に試すことを動かす",
    });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(screen.getByRole("region", { name: "次に試すこと" })).toHaveStyle({
      left: "-760px",
      top: "518px",
    });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(props.onMove).toHaveBeenCalledWith("nextSteps", -760, 518);
  });

  it("見出しで方向キーを押すと、札を少しずつ動かせる", () => {
    const { props } = setup();
    const handle = screen.getByRole("button", {
      name: "次に試すことを動かす",
    });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(props.onMove).toHaveBeenLastCalledWith("nextSteps", -760, 488);
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(props.onMove).toHaveBeenLastCalledWith("nextSteps", -780, 468);
    fireEvent.keyDown(handle, { key: "Enter" });
    expect(props.onMove).toHaveBeenCalledTimes(2);
  });

  it("見出しを押すと札を選び（Shift で足す）、選んだ札に印と範囲選択で拾う鍵を付ける", () => {
    const onSelect = vi.fn();
    const { rerender } = render(<div />);
    rerender(
      <ContinuationOutcomeLayer
        rects={
          new Map([
            ["nextSteps", { x: -780, y: 488, width: 360, height: 320 }],
          ] as const)
        }
        steps={steps}
        getZoom={() => 2}
        onMove={vi.fn()}
        onSelect={onSelect}
      />,
    );
    const card = screen.getByRole("region", { name: "次に試すこと" });
    expect(card).toHaveAttribute("data-board-pick", "outcome:nextSteps");
    expect(card).not.toHaveAttribute("data-selected");
    const handle = screen.getByRole("button", {
      name: "次に試すことを動かす",
    });
    expect(handle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(handle, { detail: 1, shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith("nextSteps", true, false);
    fireEvent.click(handle, { detail: 0 });
    expect(onSelect).toHaveBeenLastCalledWith("nextSteps", false, true);
    rerender(
      <ContinuationOutcomeLayer
        rects={
          new Map([
            ["nextSteps", { x: -780, y: 488, width: 360, height: 320 }],
          ] as const)
        }
        steps={steps}
        getZoom={() => 2}
        onMove={vi.fn()}
        selected={new Set(["nextSteps"])}
        onSelect={onSelect}
      />,
    );
    expect(
      screen.getByRole("region", { name: "次に試すこと" }),
    ).toHaveAttribute("data-selected", "true");
    expect(
      screen.getByRole("button", { name: "次に試すことを動かす" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("引きずって動かした後の click では選ばない", () => {
    const onSelect = vi.fn();
    setup({ onSelect });
    const handle = screen.getByRole("button", {
      name: "次に試すことを動かす",
    });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 140, clientY: 160 });
    fireEvent.click(handle, { detail: 1 });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(handle, { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith("nextSteps", false, false);
  });

  it("つながっていないときは動かせない", () => {
    const { props } = setup({ disabled: true });
    const handle = screen.getByRole("button", {
      name: "次に試すことを動かす",
    });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 80, clientY: 0 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 80, clientY: 0 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("位置の無い札（次に試すことが無い）は出さない", () => {
    setup({ rects: new Map() });
    expect(screen.queryByRole("region", { name: "次に試すこと" })).toBeNull();
  });
});
