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
    onViewChange: vi.fn(),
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

  it("見出しの「PRD」を押すと札を選び（Shift で足す）、選んだ札に印と範囲選択で拾う鍵を付ける", () => {
    const onSelect = vi.fn();
    setup({ onSelect, selected: true });
    const card = screen.getByRole("region", { name: "PRD" });
    expect(card).toHaveAttribute("data-board-pick", "prd");
    expect(card).toHaveAttribute("data-selected", "true");
    const select = screen.getByRole("button", { name: "PRD を選ぶ" });
    expect(select).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(select, { detail: 1, shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith(true, false);
    fireEvent.click(select, { detail: 0 });
    expect(onSelect).toHaveBeenLastCalledWith(false, true);
  });

  it("選べないときは見出しをただの文字にする", () => {
    setup();
    expect(screen.queryByRole("button", { name: "PRD を選ぶ" })).toBeNull();
    expect(screen.getByRole("region", { name: "PRD" })).not.toHaveAttribute(
      "data-board-pick",
    );
  });

  it("「全画面で開く」で全画面に切り替える", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "全画面で開く" }));
    expect(props.onViewChange).toHaveBeenCalledWith("full");
  });

  it("横に並べられないときは「横に並べて開く」を出さない", () => {
    setup({ sideAvailable: false });
    expect(
      screen.queryByRole("button", { name: "横に並べて開く" }),
    ).not.toBeInTheDocument();
  });

  it("読むだけの札の中を押すと、横に並べて開く", () => {
    const sections = [
      { key: "problem" as const, label: "課題", body: "探す", byAi: false },
    ];
    const { props } = setup({ sections });
    fireEvent.click(screen.getByText("探す"));
    expect(props.onViewChange).toHaveBeenCalledWith("side");
  });

  it("横に並べられないときは、札の中を押すと全画面で開く", () => {
    const sections = [
      { key: "problem" as const, label: "課題", body: "探す", byAi: false },
    ];
    const { props } = setup({ sections, sideAvailable: false });
    fireEvent.click(screen.getByText("探す"));
    expect(props.onViewChange).toHaveBeenCalledWith("full");
  });

  it("Shift・⌘ を押しながら札の中を押すと、開かずに選びに足す", () => {
    const sections = [
      { key: "problem" as const, label: "課題", body: "探す", byAi: false },
    ];
    const onSelect = vi.fn();
    const { props } = setup({ sections, onSelect });
    fireEvent.click(screen.getByText("探す"), { shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith(true, false);
    fireEvent.click(screen.getByText("探す"), { metaKey: true });
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(props.onViewChange).not.toHaveBeenCalled();
  });

  it("要約の形でも、いま一緒に書いている人の名札を出す", () => {
    setup({
      sections: [{ key: "users", label: "使う人", body: "", byAi: false }],
      peers: [{ clientId: 2, name: "検証B", colorId: "yellow" }],
    });
    expect(
      screen.getByRole("list", { name: "いま一緒に書いている人" }),
    ).toHaveTextContent("検証B");
  });
});
