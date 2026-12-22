import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardAlert } from "./board-alert";

afterEach(() => vi.restoreAllMocks());

describe("盤面の短い知らせ", () => {
  it("通知の間だけ出し、残り1分だけ読み上げ、操作は下の付箋へ通す", () => {
    const { rerender } = render(<BoardAlert kind={null} />);
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();

    rerender(<BoardAlert kind="oneMinute" />);
    expect(status).toHaveTextContent("あと1分！");
    expect(screen.getByTestId("board-alert")).toHaveClass(
      "pointer-events-none",
    );

    // 時間切れはタイマー本体とキャラクターが読み上げるので重ねない。
    rerender(<BoardAlert kind="timeUp" />);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      "時間になりました！",
    );
    expect(status).toBeEmptyDOMElement();

    rerender(<BoardAlert kind={null} />);
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
    expect(status).toBeEmptyDOMElement();
  });

  it("個人で書いている間の残り1分だけ、もう少し書く誘いを添える", () => {
    const { rerender } = render(<BoardAlert kind="oneMinute" isWriting />);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      "あと1分！もう1〜2枚、書いてみよう",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "もう1〜2枚、書いてみよう",
    );
    rerender(<BoardAlert kind="oneMinute" />);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(/^あと1分！$/);
    rerender(<BoardAlert kind="timeUp" isWriting />);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      /^時間になりました！$/,
    );
  });

  it("自分の番の知らせは「あなたの番です！」だけを中央に出し、読み上げにも伝える", () => {
    const { rerender } = render(<BoardAlert kind={null} />);
    const status = screen.getByRole("status");

    rerender(<BoardAlert kind="yourTurn" />);
    const alert = screen.getByTestId("board-alert");
    expect(alert).toHaveTextContent(/^あなたの番です！$/);
    expect(alert).toHaveClass("pointer-events-none");
    expect(alert.querySelector("button, a")).toBeNull();
    expect(status).toHaveTextContent("あなたの番です！");
  });

  it("左右が重なる帯・発表者の札・困った知らせのいちばん下のすぐ下に出し、離れた物は避けない", async () => {
    const rects: Record<string, [number, number, number]> = {
      // 左・右・下
      "board-step-bar": [450, 750, 110],
      "sharing-current-presenter": [400, 800, 180],
      "board-control-hud": [1000, 1190, 300],
      "board-failure-notice": [450, 780, 260],
    };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const [left, right, bottom] = rects[this.dataset.testid ?? ""] ?? [
          0, 1200, 800,
        ];
        return DOMRect.fromRect({
          x: left,
          width: right - left,
          height: bottom,
        });
      },
    );
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
      {},
    ] as unknown as DOMRectList);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    const board = (withFailure: boolean) => (
      <div data-testid="root">
        <div data-testid="board-step-bar" />
        <div data-testid="sharing-current-presenter" />
        <div data-testid="board-control-hud" />
        {withFailure ? <div data-testid="board-failure-notice" /> : null}
        <BoardAlert kind="yourTurn" />
      </div>
    );
    const view = render(board(false));
    expect(screen.getByTestId("board-alert")).toHaveStyle({
      paddingTop: "188px",
    });
    // 出ている間に失敗の札が増えたら、その下へずらす。
    view.rerender(board(true));
    await waitFor(() =>
      expect(screen.getByTestId("board-alert")).toHaveStyle({
        paddingTop: "268px",
      }),
    );
  });

  it("出ている間だけ、同じ所に出る一言を隠す印を盤面に付ける", () => {
    const view = render(<BoardAlert kind="timeUp" />);
    expect(view.container).toHaveAttribute("data-board-alert-visible");
    view.rerender(<BoardAlert kind={null} />);
    expect(view.container).not.toHaveAttribute("data-board-alert-visible");
  });
});
