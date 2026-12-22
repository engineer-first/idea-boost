import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BRANCH_DRAFT_ID } from "../logic/use-branch-drafts";
import {
  BoardBranchLines,
  BoardBranchToggles,
  BRANCH_KNOT,
  BRANCH_TUCK,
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

  it("たたむボタンを、描いている付箋の右端から出る線の上に載せる（ふきだし型は幅が狭い）", () => {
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
    // ボタンの真ん中が、付箋の右端から BRANCH_KNOT だけ右の、線の結び目に来る。
    expect(
      screen.getAllByRole("button", { name: "枝をたたむ" })[0].style.left,
    ).toBe(`${16 + 80 + BRANCH_KNOT}px`);
  });

  it("たたむボタンを指している間だけ付箋に印を付け、指したままボタンが消えても残さない", () => {
    const board = (shown: typeof branches) => (
      <>
        <div data-board-note-id="root" data-testid="host" />
        <BoardBranchToggles
          notes={notes}
          branches={shown}
          collapsed={new Set()}
          onToggle={vi.fn()}
        />
      </>
    );
    const { rerender } = render(board(branches));
    const host = screen.getByTestId("host");
    const toggle = screen.getAllByRole("button", { name: "枝をたたむ" })[0];
    fireEvent.pointerEnter(toggle);
    expect(host).toHaveAttribute("data-grow-held");
    rerender(board(branches));
    expect(host).toHaveAttribute("data-grow-held");
    fireEvent.pointerLeave(toggle);
    expect(host).not.toHaveAttribute("data-grow-held");
    fireEvent.pointerEnter(toggle);
    rerender(board([]));
    expect(host).not.toHaveAttribute("data-grow-held");
  });

  describe("マインドマップの線を伸ばして出す時", () => {
    const at = (id: string, x: number) => ({ ...notes[0], id, x });
    const drawnIds = (container: HTMLElement) =>
      [...container.querySelectorAll<SVGPathElement>("[data-drawn]")].map(
        (line) => line.dataset.branchChild,
      );
    const lines = (
      shown: typeof notes,
      links: typeof branches,
      entering?: ReadonlySet<string>,
    ) => (
      <BoardBranchLines
        colorful
        notes={shown}
        branches={links}
        entering={entering}
      />
    );

    it("部屋を開いた時は伸ばさず、たたんだ枝を広げた時は隠れていた線だけ 1 回伸ばす", () => {
      const { container, rerender } = render(lines(notes, branches));
      expect(drawnIds(container)).toEqual([]);
      // 「a」とその子を隠して、広げる。
      rerender(lines(notes.slice(0, 1), branches));
      rerender(lines(notes, branches));
      const drawn = drawnIds(container);
      expect(drawn).toHaveLength(3);
      // 描き直しても、出ている線は入れ替わらない（伸ばし直さない）。
      const before = [...container.querySelectorAll("[data-drawn]")];
      rerender(lines([...notes], [...branches]));
      expect([...container.querySelectorAll("[data-drawn]")]).toEqual(before);
    });

    it("自分で足した枝は書きかけの時だけ伸ばし、送信中と届いた付箋へ入れ替わる時は伸ばさない", () => {
      const root = at("root", 0);
      const link = (childId: string) => ({ parentId: "root", childId });
      const { container, rerender } = render(lines([root], []));
      rerender(
        lines([root, at(BRANCH_DRAFT_ID, 300)], [link(BRANCH_DRAFT_ID)]),
      );
      expect(drawnIds(container)).toEqual([BRANCH_DRAFT_ID]);
      rerender(lines([root, at("pending", 300)], [link("pending")]));
      expect(drawnIds(container)).toEqual([]);
      rerender(lines([root, at("saved", 300)], [link("saved")]));
      expect(drawnIds(container)).toEqual([]);
    });

    it("ほかの人が足した枝を伸ばし、ふわっと出し終えた後も伸ばし直さない", () => {
      const root = at("root", 0);
      const added = at("added", 300);
      const links = [{ parentId: "root", childId: "added" }];
      const { container, rerender } = render(lines([root], []));
      rerender(lines([root, added], links, new Set(["added"])));
      const line = container.querySelector("[data-drawn]");
      expect(line).toHaveAttribute("data-branch-child", "added");
      rerender(lines([root, added], links, new Set()));
      expect(container.querySelector("[data-drawn]")).toBe(line);
    });
  });

  it("たたむボタンは開いていると「−」、たたむと枝の色を持ち、枚数を出す", () => {
    const { rerender } = render(
      <BoardBranchToggles
        colorful
        notes={notes}
        branches={branches}
        collapsed={new Set()}
        onToggle={vi.fn()}
      />,
    );
    const open = screen.getAllByRole("button", { name: "枝をたたむ" })[0];
    expect(open).toHaveTextContent("");
    expect(open).toHaveAttribute("data-branch-color", "1");
    rerender(
      <BoardBranchToggles
        colorful
        notes={notes.slice(0, 1)}
        branches={branches}
        collapsed={new Set(["root"])}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /広げる/ })).toHaveTextContent(
      "3",
    );
  });

  it("線は親の付箋の端から結び目まで真っすぐ出て、そこから子の付箋の端まで切れずに続く", () => {
    const { container } = render(
      <BoardBranchLines notes={notes} branches={branches} />,
    );
    const root = notes[0];
    const a = notes[1];
    const right = root.x + root.width;
    const middle = root.y + root.height / 2;
    // 付箋の下へ少しもぐらせて、付箋と線のあいだにすき間を作らない。結び目までの線は親ごとに 1 本。
    expect(stemOf(container, "root")).toHaveAttribute(
      "d",
      `M${right - BRANCH_TUCK} ${middle}H${right + BRANCH_KNOT}`,
    );
    expect(lineTo(container, "a")?.getAttribute("d")).toMatch(
      new RegExp(
        `^M${right + BRANCH_KNOT} ${middle}C.* ${a.x + BRANCH_TUCK} ${a.y + a.height / 2}$`,
      ),
    );
  });

  it("たたんで子が隠れた付箋にも、結び目までの短い線を出して、ボタンを線の上に載せる", () => {
    const { container } = render(
      <BoardBranchLines notes={notes.slice(0, 1)} branches={branches} />,
    );
    expect(lineTo(container, "a")).toBeNull();
    expect(stemOf(container, "root")).not.toBeNull();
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

  const stemOf = (container: HTMLElement, parent: string) =>
    container.querySelector(
      `[data-testid="board-branch-stem"][data-branch-parent="${parent}"]`,
    );
  const lineTo = (container: HTMLElement, child: string) =>
    container.querySelector(
      `[data-testid="board-branch"][data-branch-child="${child}"]`,
    );

  it("色を付けると、根から何段目かで線の色を変え、同じ段の枝は同じ色にする", () => {
    const { container } = render(
      <BoardBranchLines notes={notes} branches={branches} colorful />,
    );
    const color = (child: string) =>
      lineTo(container, child)?.getAttribute("data-branch-color");
    // 1 段目は branch-1（青）、2 段目は branch-3（緑）。
    expect(color("a")).toBe("1");
    expect(color("b")).toBe("1");
    expect(color("c")).toBe("3");
  });

  it("段の色は、落ち着いた色から順に 6 段で一巡する", () => {
    const deep = Array.from({ length: 8 }, (_, index) => ({
      id: `n${index}`,
      x: index * 300,
      y: 0,
      width: 100,
      height: 40,
    }));
    const chain = deep.slice(1).map((note, index) => ({
      parentId: `n${index}`,
      childId: note.id,
    }));
    const { container } = render(
      <BoardBranchLines notes={deep} branches={chain} colorful />,
    );
    expect(
      chain.map((branch) =>
        lineTo(container, branch.childId)?.getAttribute("data-branch-color"),
      ),
    ).toEqual(["1", "3", "5", "6", "4", "2", "1"]);
  });

  it("親から出る結び目までの線と丸は、子への線と同じ段の色にする（根でも分かれない）", () => {
    const { container } = render(
      <BoardBranchLines notes={notes} branches={branches} colorful />,
    );
    expect(
      container
        .querySelector(
          '[data-testid="board-branch-stem"][data-branch-parent="root"]',
        )
        ?.getAttribute("style"),
    ).toContain("--ib-color-branch-1");
    render(
      <BoardBranchToggles
        notes={notes}
        branches={branches}
        collapsed={new Set()}
        onToggle={vi.fn()}
        colorful
      />,
    );
    expect(
      screen
        .getAllByRole("button", { name: "枝をたたむ" })[1]
        .getAttribute("style"),
    ).toContain("--ib-color-branch-3");
  });

  it("色を付けないときは、どの枝も同じ色で描く", () => {
    const { container } = render(
      <BoardBranchLines notes={notes} branches={branches} />,
    );
    expect(lineTo(container, "a")).not.toHaveAttribute("data-branch-color");
  });

  describe("根の左へ伸ばした枝", () => {
    // root の右に a、左に l、l の左に l1。
    const sideNotes = [
      { id: "root", x: 0, y: 0, width: 100, height: 40 },
      { id: "a", x: 172, y: 0, width: 100, height: 40 },
      { id: "l", x: -172, y: 0, width: 100, height: 40 },
      { id: "l1", x: -344, y: 0, width: 100, height: 40 },
    ];
    const sideBranches = [
      { parentId: "root", childId: "a" },
      { parentId: "root", childId: "l" },
      { parentId: "l", childId: "l1" },
    ];
    const left = new Set(["l"]);

    it("左の枝は親の左端から結び目まで出て、子の右端まで続き、その先の枝も左へ伸びる", () => {
      const { container } = render(
        <BoardBranchLines
          notes={sideNotes}
          branches={sideBranches}
          left={left}
        />,
      );
      expect(lineTo(container, "l")?.getAttribute("d")).toMatch(
        new RegExp(`^M${-BRANCH_KNOT} 20C.* ${-72 - BRANCH_TUCK} 20$`),
      );
      expect(lineTo(container, "l1")?.getAttribute("d")).toMatch(
        new RegExp(`^M${-172 - BRANCH_KNOT} 20C.* ${-244 - BRANCH_TUCK} 20$`),
      );
      // 根は左右の両方に結び目までの線を出す。
      const stems = [
        ...container.querySelectorAll(
          '[data-testid="board-branch-stem"][data-branch-parent="root"]',
        ),
      ].map((stem) => stem.getAttribute("d"));
      expect(stems.sort()).toEqual(
        [
          `M${100 - BRANCH_TUCK} 20H${100 + BRANCH_KNOT}`,
          `M${BRANCH_TUCK} 20H${-BRANCH_KNOT}`,
        ].sort(),
      );
    });

    it("右の枝の付箋を掴んで親の左まで運んでいる間は、線も親の左から出す（回り込ませない）", () => {
      const held = sideNotes.map((note) =>
        note.id === "a" ? { ...note, x: -300 } : note,
      );
      const { container } = render(
        <BoardBranchLines notes={held} branches={sideBranches} left={left} />,
      );
      expect(lineTo(container, "a")?.getAttribute("d")).toMatch(
        new RegExp(`^M${-BRANCH_KNOT} 20C.* ${-200 - BRANCH_TUCK} 20$`),
      );
    });

    it("左の枝の付箋のたたむボタンは、左の結び目に載せる", () => {
      render(
        <BoardBranchToggles
          notes={sideNotes}
          branches={sideBranches}
          left={left}
          collapsed={new Set()}
          onToggle={vi.fn()}
        />,
      );
      const [rootToggle, leftToggle] = screen.getAllByRole("button", {
        name: "枝をたたむ",
      });
      expect(rootToggle.style.left).toBe(`${100 + BRANCH_KNOT}px`);
      expect(leftToggle.style.left).toBe(`${-172 - BRANCH_KNOT}px`);
    });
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
      ).toHaveAttribute(
        "d",
        expect.stringMatching(
          new RegExp(`^M${1100 - BRANCH_TUCK} 650H${1100 + BRANCH_KNOT}C`),
        ),
      );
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
