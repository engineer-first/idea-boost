import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BoardBranchLines,
  BoardBranchToggles,
  MindMapDropPreview,
} from "./board-branches";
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

  const lineTo = (container: HTMLElement, child: string) =>
    container.querySelector(
      `[data-testid="board-branch"][data-branch-child="${child}"]`,
    );

  it("色を付けると、根から出る枝ごとに色を変え、その先の枝は同じ色を受け継ぐ", () => {
    const { container } = render(
      <BoardBranchLines notes={notes} branches={branches} colorful />,
    );
    const color = (child: string) =>
      lineTo(container, child)?.getAttribute("data-branch-color");
    expect(color("a")).toBe("1");
    expect(color("b")).toBe("2");
    expect(color("c")).toBe("1");
  });

  it("色は枝の並びの順で振り、掴んで上下に動かしている間は変えない", () => {
    // b を a より上へ動かしても（並べ替えが決まるまでは）、a が 1 色目のまま。
    const moved = notes.map((note) =>
      note.id === "b" ? { ...note, y: -500 } : note,
    );
    const { container } = render(
      <BoardBranchLines notes={moved} branches={branches} colorful />,
    );
    expect(lineTo(container, "a")?.getAttribute("data-branch-color")).toBe("1");
    expect(lineTo(container, "b")?.getAttribute("data-branch-color")).toBe("2");
  });

  it("色を付けないときは、どの枝も同じ色で描く", () => {
    const { container } = render(
      <BoardBranchLines notes={notes} branches={branches} />,
    );
    expect(lineTo(container, "a")).not.toHaveAttribute("data-branch-color");
  });

  describe("掴んだ付箋を離す先の見せ方", () => {
    it("並べ替えは、入る所に線を引く", () => {
      render(
        <MindMapDropPreview
          intent={{
            kind: "reorder",
            parentId: "root",
            childId: "c",
            beforeChildId: "a",
            line: { x: 272, y: -124, width: 200 },
          }}
          target={null}
        />,
      );
      expect(screen.getByTestId("mind-map-insert-line")).toHaveStyle({
        left: "272px",
        width: "200px",
      });
      expect(screen.queryByTestId("mind-map-drop-target")).toBeNull();
    });

    it("つなぎ直しは、つなぐ先を輪で囲み、つなぐ先から掴んだ付箋へ下書きの線を引く", () => {
      const { container } = render(
        <MindMapDropPreview
          intent={{
            kind: "connect",
            parentId: "other",
            childId: "c",
            from: { x: 1100, y: 650 },
            to: { x: 880, y: 670 },
          }}
          target={{ id: "other", x: 900, y: 600, width: 200, height: 100 }}
        />,
      );
      expect(screen.getByTestId("mind-map-drop-target")).toHaveStyle({
        left: "900px",
        top: "600px",
        width: "200px",
        height: "100px",
      });
      expect(
        container.querySelector('[data-testid="mind-map-drop-line"]'),
      ).toHaveAttribute("d", expect.stringMatching(/^M1138 650C/));
    });

    it("つなぎ直す間は、今の親からの線を薄くする", () => {
      const { container } = render(
        <BoardBranchLines notes={notes} branches={branches} dimmed="a" />,
      );
      expect(lineTo(container, "a")).toHaveAttribute("data-dimmed", "true");
      expect(lineTo(container, "b")).not.toHaveAttribute("data-dimmed");
    });
  });

  describe("動かすとき", () => {
    afterEach(() => vi.useRealTimers());

    it("線も付箋と同じ時間をかけて、前の位置から新しい位置へ移る", () => {
      vi.useFakeTimers({
        toFake: [
          "requestAnimationFrame",
          "cancelAnimationFrame",
          "performance",
          "Date",
          "setTimeout",
        ],
      });
      const moved = notes.map((note) =>
        note.id === "b" ? { ...note, y: note.y + 200 } : note,
      );
      const { container: still } = render(
        <BoardBranchLines notes={moved} branches={branches} />,
      );
      const final = lineTo(still, "b")?.getAttribute("d");
      const { container, rerender } = render(
        <BoardBranchLines notes={notes} branches={branches} animate />,
      );
      const before = lineTo(container, "b")?.getAttribute("d");
      rerender(<BoardBranchLines notes={moved} branches={branches} animate />);
      expect(lineTo(container, "b")?.getAttribute("d")).toBe(before);
      act(() => vi.advanceTimersByTime(250));
      const middle = lineTo(container, "b")?.getAttribute("d");
      expect(middle).not.toBe(before);
      expect(middle).not.toBe(final);
      act(() => vi.advanceTimersByTime(400));
      expect(lineTo(container, "b")?.getAttribute("d")).toBe(final);
    });

    it("大きさだけが変わったときは、線もすぐ付箋の端に付け直す", () => {
      vi.useFakeTimers({
        toFake: [
          "requestAnimationFrame",
          "cancelAnimationFrame",
          "performance",
          "Date",
          "setTimeout",
        ],
      });
      const wider = notes.map((note) =>
        note.id === "root" ? { ...note, width: note.width - 60 } : note,
      );
      const { container: still } = render(
        <BoardBranchLines notes={wider} branches={branches} />,
      );
      const final = lineTo(still, "b")?.getAttribute("d");
      const { container, rerender } = render(
        <BoardBranchLines notes={notes} branches={branches} animate />,
      );
      rerender(<BoardBranchLines notes={wider} branches={branches} animate />);
      expect(lineTo(container, "b")?.getAttribute("d")).toBe(final);
    });
  });
});
