import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { completedBoardFixture } from "@/contracts/completed-rooms.fixture";
import { CompletedBoardView } from "./completed-board-view";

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
});
