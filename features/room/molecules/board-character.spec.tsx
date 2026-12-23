import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardCharacter } from "./board-character";

describe("ボードのキャラクター", () => {
  it("一言がない間は先生も吹き出しも描画せず、読み上げ用の枠だけを残す", () => {
    render(<BoardCharacter message={null} />);
    expect(screen.queryByTestId("board-character")).not.toBeInTheDocument();
    // 読み上げソフトは既存の枠の中身の変化を読むため、枠は常に置いておく。
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
  it("一言に道具のボタンを添えられ、ボタンは押せて読み上げにも出る。読み上げの枠は入れ替えない", () => {
    const onClick = vi.fn();
    const { rerender } = render(<BoardCharacter message="残り30秒" />);
    const status = screen.getByRole("status");
    rerender(
      <BoardCharacter
        message="時間を決めて、もう少し出してみる？"
        actions={
          <button type="button" onClick={onClick}>
            タイマー
          </button>
        }
      />,
    );
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent("時間を決めて、もう少し出してみる？");
    const bubble = screen.getByTestId("board-character-bubble");
    const button = within(bubble).getByRole("button", { name: "タイマー" });
    button.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("一言と装飾の先生を表示し、一言が消えると両方を取り除く", () => {
    const { rerender } = render(<BoardCharacter message={null} />);
    const status = screen.getByRole("status");
    rerender(<BoardCharacter message="残り30秒" />);
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent("残り30秒");
    expect(screen.getByTestId("board-character-bubble")).toHaveTextContent(
      "残り30秒",
    );
    expect(
      screen.getByTestId("board-character").querySelector("svg"),
    ).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(<BoardCharacter message={null} />);
    expect(screen.queryByTestId("board-character")).not.toBeInTheDocument();
    expect(status).toBeEmptyDOMElement();
  });
  it("居続けるときは、一言が無い間も絵を残し、一言が出入りしても絵を出し直さない", () => {
    const { rerender } = render(<BoardCharacter message={null} stays />);
    const actor = screen.getByTestId("board-character-actor");
    expect(
      screen.queryByTestId("board-character-bubble"),
    ).not.toBeInTheDocument();
    rerender(<BoardCharacter message="残り30秒" stays />);
    expect(screen.getByTestId("board-character-actor")).toBe(actor);
    expect(screen.getByTestId("board-character-bubble")).toHaveTextContent(
      "残り30秒",
    );
    rerender(<BoardCharacter message={null} stays />);
    expect(screen.getByTestId("board-character-actor")).toBe(actor);
  });
  it("吹き出しは一文字ずつ順に出るよう文字を分け、読み上げ用の枠には全文を1回だけ置く", () => {
    render(<BoardCharacter message="次は投票だよ👨‍👩‍👧" />);
    const bubble = screen.getByTestId("board-character-bubble");
    // 表示中も全文が DOM にあり、吹き出しの幅は最初から全文で決まる。
    expect(bubble).toHaveTextContent("次は投票だよ👨‍👩‍👧");
    const chars = bubble.querySelectorAll<HTMLElement>("[data-char]");
    // 家族の絵文字のように複数のコードポイントでできた1文字も分けない。
    expect(Array.from(chars, (c) => c.textContent)).toEqual([
      ..."次は投票だよ",
      "👨‍👩‍👧",
    ]);
    expect(
      Array.from(chars, (c) => c.style.getPropertyValue("--char-index")),
    ).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
    // 文字を出す間隔の合計は文字数によらず一定にする（実際の秒数は CSS の開始待ちを足して
    // 1秒前後。秒数そのものは stories と表示レビューで確かめる）。
    const step = Number.parseFloat(
      bubble.style.getPropertyValue("--char-step"),
    );
    expect(step * chars.length).toBeGreaterThan(500);
    expect(step * chars.length).toBeLessThanOrEqual(1100);
    expect(bubble).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      /^次は投票だよ👨‍👩‍👧$/,
    );
  });

  it("のぞいていた所があれば、そこから飛び出す分の距離を絵に渡す。戻るときの距離ものぞく側へ渡す", () => {
    const perch = document.createElement("div");
    perch.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
    perch.getBoundingClientRect = () => new DOMRect(400, 60, 72, 56);
    render(<BoardCharacter message="残り30秒" perchRef={{ current: perch }} />);
    const actor = screen.getByTestId("board-character-actor");
    expect(actor).toHaveAttribute("data-entrance", "fly");
    expect(actor.style.getPropertyValue("--fly-x")).toBe("436px");
    expect(actor.style.getPropertyValue("--fly-y")).toBe("88px");
    expect(perch.style.getPropertyValue("--fly-x")).toBe("-436px");
    expect(perch.style.getPropertyValue("--fly-y")).toBe("-88px");
  });
  it("のぞいている所が画面に無ければ、その場に出る", () => {
    const perch = document.createElement("div");
    render(<BoardCharacter message="残り30秒" perchRef={{ current: perch }} />);
    expect(screen.getByTestId("board-character-actor")).toHaveAttribute(
      "data-entrance",
      "pop",
    );
  });
  it("話している間に決まったときも、目がにっこりする", () => {
    render(<BoardCharacter message="残り30秒" happy />);
    expect(screen.getByTestId("hirame")).toHaveAttribute("data-mood", "happy");
  });
  it("一言が続けて替わるときは、絵を出し直さず吹き出しだけを替える", () => {
    const { rerender } = render(<BoardCharacter message="残り30秒" />);
    const actor = screen.getByTestId("board-character-actor");
    const bubble = screen.getByTestId("board-character-bubble");
    rerender(<BoardCharacter message="時間になったよ" />);
    expect(screen.getByTestId("board-character-actor")).toBe(actor);
    expect(screen.getByTestId("board-character-bubble")).not.toBe(bubble);
  });

  describe("Intl.Segmenter がない古いブラウザ", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.resetModules();
    });
    it("読み込みで壊れず、吹き出しの文字をコードポイント単位で順に出す", async () => {
      vi.stubGlobal("Intl", { ...Intl, Segmenter: undefined });
      vi.resetModules();
      const { BoardCharacter: Fallback } = await import("./board-character");
      render(<Fallback message="次は🎉" />);
      const chars = screen
        .getByTestId("board-character-bubble")
        .querySelectorAll("[data-char]");
      expect(Array.from(chars, (c) => c.textContent)).toEqual([
        "次",
        "は",
        "🎉",
      ]);
    });
  });
});
