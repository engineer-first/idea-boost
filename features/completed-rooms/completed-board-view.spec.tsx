import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { completedBoardFixture } from "@/contracts/completed-rooms.fixture";
import { CompletedBoardView } from "./completed-board-view";
import { completedMapBoardFixture as mapBoard } from "./completed-history.fixture";

function decidedBoard(phase: 1 | 2 | 3) {
  const board = completedBoardFixture({ phase });
  board.notes[1].excluded = true;
  board.decisions = [
    { phase, noteId: board.notes[0].id, content: board.notes[0].content },
  ];
  return board;
}

describe("見返す場面の盤面", () => {
  it.each([1, 2, 3] as const)(
    "フェーズ%sの付箋は、本文・採用・除外・グループを読み上げられる形で並べ、内部座標を出さない",
    (phase) => {
      const board = decidedBoard(phase);
      board.notes[0].x = 1145.80481372;
      board.notes[0].y = -16.08523418;
      render(<CompletedBoardView board={board} />);
      const notes = within(screen.getByRole("list")).getAllByRole("button");
      expect(notes).toHaveLength(2);
      expect(
        screen.getByRole("button", {
          name: /空きコマに一緒に勉強する仲間が見つからない.*採用済み.*グループ：つながりのきっかけ/,
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", {
          name: /声をかけるきっかけがない.*除外済み.*グループ：つながりのきっかけ/,
        }),
      ).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(/1145|-16\.08/);
    },
  );

  it("付箋を押すと、その場に全文・採用・グループを出し、Escape で閉じて付箋へ戻る", () => {
    const board = decidedBoard(1);
    board.notes[0].content = "とても長い付箋の本文。".repeat(40);
    render(<CompletedBoardView board={board} />);
    const note = screen.getByRole("button", { name: /とても長い付箋の本文/ });
    expect(note).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(note);
    expect(note).toHaveAttribute("aria-expanded", "true");
    const detail = screen.getByRole("dialog");
    expect(detail).toHaveTextContent(board.notes[0].content);
    expect(detail).toHaveTextContent("採用済み");
    expect(detail).toHaveTextContent("グループ：つながりのきっかけ");
    fireEvent.keyDown(detail, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(note).toHaveFocus();
  });

  it("全面に重ねて開いた面で、全文を出しているときの Escape は全文だけを閉じ、次の Escape で面を閉じる", () => {
    const onOpenChange = vi.fn();
    const board = decidedBoard(1);
    render(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>経緯</DialogTitle>
          <CompletedBoardView board={board} />
        </DialogContent>
      </Dialog>,
    );
    const note = screen.getByRole("button", {
      name: new RegExp(board.notes[0].content),
    });
    fireEvent.click(note);
    expect(
      screen.getByRole("dialog", { name: "付箋の全文" }),
    ).toBeInTheDocument();
    // 押したボタンにフォーカスが移らないブラウザ（Safari）では、入力の位置は面に残る。
    screen.getByRole("dialog", { name: "経緯" }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    expect(
      screen.queryByRole("dialog", { name: "付箋の全文" }),
    ).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("盤面の外のメニューなどに入力の位置があるときの Escape は、全文で受けずにそのメニューへ渡す", () => {
    const board = decidedBoard(1);
    const onOuterEscape = vi.fn();
    render(
      <>
        <CompletedBoardView board={board} />
        <div role="menu">
          <button
            type="button"
            role="menuitem"
            onKeyDown={(event) => event.key === "Escape" && onOuterEscape()}
          >
            外のメニュー
          </button>
        </div>
      </>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(board.notes[0].content) }),
    );
    const outer = screen.getByRole("menuitem", { name: "外のメニュー" });
    outer.focus();
    fireEvent.keyDown(outer, { key: "Escape" });
    expect(onOuterEscape).toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "付箋の全文" }),
    ).toBeInTheDocument();
  });

  it("付箋に灰色の細い縁を付け、除外した付箋は破線の縁にする", () => {
    const board = decidedBoard(1);
    board.notes[1].excluded = true;
    render(<CompletedBoardView board={board} />);
    const [kept, excluded] = board.notes.map((note) =>
      screen.getByRole("button", {
        name: new RegExp(note.content.slice(0, 6)),
      }),
    );
    expect(kept.style.border).toBe("1px solid var(--color-border)");
    expect(excluded.style.border).toContain("dashed");
  });

  it("別の付箋を押すと、出している全文をその付箋のものに替える", () => {
    render(<CompletedBoardView board={decidedBoard(1)} />);
    fireEvent.click(
      screen.getByRole("button", { name: /空きコマに一緒に勉強する/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /声をかけるきっかけがない/ }),
    );
    const detail = screen.getByRole("dialog");
    expect(detail).toHaveTextContent("声をかけるきっかけがない");
    expect(detail).toHaveTextContent("除外済み");
    expect(detail).not.toHaveTextContent("空きコマ");
  });

  it("2 軸の盤面は、既定の軸の名前を盤面に出して読み上げに届ける", () => {
    render(
      <CompletedBoardView
        board={completedBoardFixture({ phase: 3, kind: "idea-mapping" })}
      />,
    );
    expect(screen.getByText("縦軸：価値（上ほど高い）")).toBeInTheDocument();
    expect(
      screen.getByText("横軸：実現のしやすさ（右ほど高い）"),
    ).toBeInTheDocument();
  });

  it("開始待ちで軸の名前を変えた部屋は、選んだ軸の名前を出す", () => {
    const board = completedBoardFixture({ phase: 3, kind: "idea-mapping" });
    board.ideaMapSettings = {
      axisLabels: { y: "効果", x: "手軽さ" },
      background: "cross",
    };
    render(<CompletedBoardView board={board} />);
    expect(screen.getByText("縦軸：効果（上ほど高い）")).toBeInTheDocument();
    expect(screen.getByText("横軸：手軽さ（右ほど高い）")).toBeInTheDocument();
    expect(screen.queryByText(/価値/)).not.toBeInTheDocument();
  });

  it("通常ボードは保存済みの小数座標の位置に付箋を置く", () => {
    const board = completedBoardFixture();
    board.notes[0].x = 1145.80481372;
    board.notes[0].y = -16.08523418;
    render(<CompletedBoardView board={board} />);
    const note = screen
      .getByRole("button", { name: /空きコマに一緒に勉強する/ })
      .closest("li");
    expect(note).toHaveStyle({
      left: "1145.80481372px",
      top: "-16.08523418px",
    });
  });

  it("フリーボードから決めた部屋（板の描き方）は、アイデアのフェーズでも 2 軸を出さず、書いた場所のまま描く", () => {
    const board = completedBoardFixture({
      kind: "idea-decision",
      phase: 3,
      layout: "board",
    });
    board.notes[0].x = 1145.5;
    board.notes[0].y = 320.25;
    render(<CompletedBoardView board={board} />);
    expect(screen.queryByText(/上ほど高い/)).not.toBeInTheDocument();
    const note = screen
      .getByRole("button", { name: /空きコマに一緒に勉強する/ })
      .closest("li");
    expect(note).toHaveStyle({ left: "1145.5px", top: "320.25px" });
  });

  it("付箋が 0 枚の場面は、0 枚だったことを出す", () => {
    render(
      <CompletedBoardView
        board={completedBoardFixture({ notes: [], groups: [] })}
      />,
    );
    expect(
      screen.getByText("その場面の共有付箋は0枚です。"),
    ).toBeInTheDocument();
  });

  // 経緯を全面に開いた面で、帯の下に残る盤面の広さ（1280×800）。
  describe("PC 1280×800 の経緯の盤面の広さで", () => {
    const STAGE = { width: 1246, height: 620 };
    function pcStage() {
      const width = vi
        .spyOn(HTMLElement.prototype, "clientWidth", "get")
        .mockReturnValue(STAGE.width);
      const height = vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockReturnValue(STAGE.height);
      onTestFinished(() => {
        width.mockRestore();
        height.mockRestore();
      });
    }
    /** 付箋を描く倍率、盤面の高さ、付箋の左右の端（盤面の座標から画面の位置へ写したもの）。 */
    function drawn() {
      const content = screen.getByRole("list").parentElement as HTMLElement;
      const [x, , scale] = [
        ...content.style.transform.matchAll(/(-?[\d.]+)(?:px)?/g),
      ].map((m) => Number(m[1]));
      const stage = content.closest("[data-board-stage]") as HTMLElement;
      const scroller = content.closest("[data-board-pan]") as HTMLElement;
      const notes = within(screen.getByRole("list"))
        .getAllByRole("listitem")
        .map((item) => Number.parseFloat(item.style.left) * scale + x);
      return {
        scale,
        height: Number.parseFloat(stage.style.height) || STAGE.height,
        /** 横に動かして見る面の幅。動かさないときは盤面の幅。 */
        panWidth: Number.parseFloat(scroller.style.width) || STAGE.width,
        left: Math.min(...notes),
        right: Math.max(...notes) + 200 * scale,
      };
    }

    it("四隅に散った 2 軸の付箋も、押さずに読める大きさで、1 画面の盤面に全体を見せる", () => {
      pcStage();
      const board = mapBoard([
        [5, 95],
        [95, 95],
        [30, 70],
        [50, 3],
      ]);
      render(<CompletedBoardView board={board} insetTop={48} />);
      const { scale, height } = drawn();
      expect(scale).toBeGreaterThanOrEqual(0.85);
      expect(height).toBe(STAGE.height);
    });

    it("付箋が多い 2 軸の盤面は、盤面を縦に伸ばして読める大きさで全体を描き、盤面の中では動かさない", () => {
      pcStage();
      render(<CompletedBoardView board={mapBoard(24)} insetTop={48} />);
      const { scale, height, left, right } = drawn();
      expect(scale).toBeGreaterThanOrEqual(0.65);
      expect(height).toBeGreaterThan(STAGE.height);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(STAGE.width);
      expect(screen.getAllByRole("button", { name: /^案/ })).toHaveLength(24);
      // 軸の名前は、付箋と同じ面に一度だけ描く（端に留める写しを出さない）。
      for (const name of [
        "縦軸：価値（上ほど高い）",
        "横軸：実現のしやすさ（右ほど高い）",
      ])
        expect(screen.getAllByText(name)).toHaveLength(1);
    });

    it("板の描き方は、離れた付箋も今までどおり 1 画面の盤面に収める", () => {
      pcStage();
      const board = completedBoardFixture();
      board.notes[1].x = 4000;
      render(<CompletedBoardView board={board} insetTop={48} />);
      const { scale, height, right } = drawn();
      expect(scale).toBeLessThan(0.7);
      expect(height).toBe(STAGE.height);
      expect(right).toBeLessThanOrEqual(STAGE.width);
    });
  });
  // スマホ 390×844 で、経緯を全面に開いた面の盤面の広さ。
  describe("スマホ 390×844 の経緯の盤面の広さで", () => {
    const STAGE = { width: 366, height: 672 };
    function phoneStage() {
      const width = vi
        .spyOn(HTMLElement.prototype, "clientWidth", "get")
        .mockReturnValue(STAGE.width);
      const height = vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockReturnValue(STAGE.height);
      onTestFinished(() => {
        width.mockRestore();
        height.mockRestore();
      });
    }
    function drawnScale() {
      const content = screen.getByRole("list").parentElement as HTMLElement;
      const scale = Number(
        /scale\(([\d.]+)\)/.exec(content.style.transform)?.[1],
      );
      const pan = content.closest("[data-board-pan]") as HTMLElement;
      return { scale, panWidth: Number.parseFloat(pan.style.width) };
    }

    it.each([
      [
        "四隅に散った 4 枚",
        () =>
          mapBoard([
            [5, 95],
            [95, 95],
            [30, 70],
            [50, 3],
          ]),
      ],
      ["24 枚", () => mapBoard(24)],
    ])(
      "%sの 2 軸は、押さずに読める大きさで描き、はみ出す分は盤面を横に動かして見る",
      (_, make) => {
        phoneStage();
        render(<CompletedBoardView board={make()} insetTop={48} />);
        const { scale, panWidth } = drawnScale();
        expect(scale).toBeGreaterThanOrEqual(0.75);
        expect(panWidth).toBeGreaterThan(STAGE.width);
      },
    );
  });
});
