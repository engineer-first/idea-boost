import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BoardAlert } from "./board-alert";

describe("画面中央の短い知らせ", () => {
  it("通知の間だけ中央に出し、残り1分だけ読み上げ、操作は下の付箋へ通す", () => {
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
});
