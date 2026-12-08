import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardBranchLines, BoardBranchToggles } from "./board-branches";
import {
  branchesFixture as branches,
  branchNotesFixture as notes,
} from "./board-branches.fixture";

describe("フリーボードの枝", () => {
  it("見えている親と子のあいだに線を引き、隠れた付箋への線は引かない", () => {
    const { container, rerender } = render(
      <BoardBranchLines notes={notes} branches={branches} />,
    );
    expect(
      container.querySelectorAll('[data-testid="board-branch"]'),
    ).toHaveLength(3);
    rerender(
      <BoardBranchLines notes={notes.slice(0, 2)} branches={branches} />,
    );
    expect(
      container.querySelectorAll('[data-testid="board-branch"]'),
    ).toHaveLength(1);
  });

  it("線とたたむボタンを、描いている付箋の右端に付ける（ふきだし型は幅が狭い）", () => {
    const narrow = notes.map((note) =>
      note.id === "root" ? { ...note, width: 80 } : note,
    );
    render(
      <BoardBranchToggles
        notes={narrow}
        branches={branches}
        collapsed={new Set()}
        onToggle={vi.fn()}
      />,
    );
    expect(
      screen.getAllByRole("button", { name: "枝をたたむ" })[0].style.left,
    ).toBe(`${16 + 80 + 6}px`);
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
      name: "たたんだ枝を広げる（3 枚）",
    });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(expand).toHaveTextContent("3");
  });
});
