import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardBranchLines, BoardBranchToggles } from "./board-branches";

const notes = [
  { id: "root", x: 0, y: 0, content: "文化祭", fontSize: 16 },
  { id: "a", x: 300, y: 0, content: "食べ物", fontSize: 16 },
  { id: "b", x: 600, y: 0, content: "焼きそば", fontSize: 16 },
];
const branches = [
  { parentId: "root", childId: "a" },
  { parentId: "a", childId: "b" },
];

describe("フリーボードの枝", () => {
  it("見えている親と子のあいだに線を引き、隠れた付箋への線は引かない", () => {
    const { container, rerender } = render(
      <BoardBranchLines notes={notes} branches={branches} />,
    );
    expect(
      container.querySelectorAll('[data-testid="board-branch"]'),
    ).toHaveLength(2);
    rerender(
      <BoardBranchLines notes={notes.slice(0, 2)} branches={branches} />,
    );
    expect(
      container.querySelectorAll('[data-testid="board-branch"]'),
    ).toHaveLength(1);
  });

  it("子のある付箋にたたむボタンを出し、たたむと隠れた枚数を出して広げられる", () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <BoardBranchToggles
        notes={notes}
        branches={branches}
        collapsed={new Set()}
        onToggle={onToggle}
      />,
    );
    expect(screen.getAllByRole("button", { name: "枝をたたむ" })).toHaveLength(
      2,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "枝をたたむ" })[0]);
    expect(onToggle).toHaveBeenCalledExactlyOnceWith("root");
    rerender(
      <BoardBranchToggles
        notes={notes.slice(0, 1)}
        branches={branches}
        collapsed={new Set(["root"])}
        onToggle={onToggle}
      />,
    );
    const expand = screen.getByRole("button", {
      name: "たたんだ枝を広げる（2 枚）",
    });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(expand).toHaveTextContent("2");
  });
});
