import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { FreeBoardComposer } from "./free-board-composer";

function setup(props: Partial<Parameters<typeof FreeBoardComposer>[0]> = {}) {
  const onAdd = vi.fn((_content: string): string | null => "op");
  render(<FreeBoardComposer onAdd={onAdd} disabled={false} {...props} />);
  const input = screen.getByRole("textbox", { name: "付箋を書く" });
  return { onAdd, input };
}

describe("フリーボードで付箋を書く欄", () => {
  it("書きかけを再読み込みの後に戻し、板に出た文は戻さない", () => {
    sessionStorage.clear();
    const draftKey = "idea-boost:composer:v1:user-a:room-a";
    const { input } = setup({ draftKey });
    fireEvent.change(input, { target: { value: "書きかけ" } });
    cleanup();
    const again = setup({ draftKey });
    expect(again.input).toHaveValue("書きかけ");
    fireEvent.keyDown(again.input, { key: "Enter" });
    cleanup();
    const posted = setup({
      draftKey,
      ownNotes: [buildNote({ content: "書きかけ" })],
    });
    expect(posted.input).toHaveValue("");
    expect(sessionStorage.length).toBe(0);
  });

  it("書いて Enter で板に出し、欄を空にして続けて書ける", () => {
    const { onAdd, input } = setup();
    fireEvent.change(input, { target: { value: "  駅前で朝市 " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledExactlyOnceWith("駅前で朝市");
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("Shift+Enter は改行、変換中の Enter と空のままの Enter は出さない", () => {
    const { onAdd, input } = setup();
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "かな" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("ボタンでも出せ、出せなかったときは書いた文を残す", () => {
    const onAdd = vi.fn((): string | null => null);
    const { input } = setup({ onAdd });
    fireEvent.change(input, { target: { value: "残る" } });
    fireEvent.click(screen.getByRole("button", { name: "板に出す" }));
    expect(onAdd).toHaveBeenCalledOnce();
    expect(input).toHaveValue("残る");
  });

  it("書けない間は送らない", () => {
    const { onAdd, input } = setup({ disabled: true });
    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "板に出す" })).toBeDisabled();
  });

  it("サーバーが付箋を作れなかったときは、書いた文を欄に戻す", () => {
    const onAdd = vi.fn((): string | null => "op-1");
    const view = render(
      <FreeBoardComposer onAdd={onAdd} disabled={false} pending={false} />,
    );
    const input = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(input, { target: { value: "戻る" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).toHaveValue("");
    view.rerender(<FreeBoardComposer onAdd={onAdd} disabled={false} pending />);
    view.rerender(
      <FreeBoardComposer onAdd={onAdd} disabled={false} pending={false} />,
    );
    expect(input).toHaveValue("戻る");
  });

  it("日本語を変換している間は欄を書き換えず、変換が終わってから戻す", () => {
    const onAdd = vi.fn((): string | null => "op-1");
    const view = render(<FreeBoardComposer onAdd={onAdd} disabled={false} />);
    const input = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(input, { target: { value: "戻る" } });
    fireEvent.keyDown(input, { key: "Enter" });
    view.rerender(<FreeBoardComposer onAdd={onAdd} disabled={false} pending />);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "つぎ" } });
    view.rerender(<FreeBoardComposer onAdd={onAdd} disabled={false} />);
    expect(input).toHaveValue("つぎ");
    fireEvent.compositionEnd(input);
    expect(input).toHaveValue("戻る\nつぎ");
  });

  it("変換の終わりが届かないまま欄を離れても、作れなかった文を戻す", () => {
    const onAdd = vi.fn((): string | null => "op-1");
    const view = render(<FreeBoardComposer onAdd={onAdd} disabled={false} />);
    const input = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(input, { target: { value: "戻る" } });
    fireEvent.keyDown(input, { key: "Enter" });
    view.rerender(<FreeBoardComposer onAdd={onAdd} disabled={false} pending />);
    fireEvent.compositionStart(input);
    view.rerender(<FreeBoardComposer onAdd={onAdd} disabled={false} />);
    expect(input).toHaveValue("");
    fireEvent.blur(input);
    expect(input).toHaveValue("戻る");
  });

  it("作れたときは欄を空のままにする", () => {
    const onAdd = vi.fn((): string | null => "op-1");
    const view = render(
      <FreeBoardComposer onAdd={onAdd} disabled={false} pending={false} />,
    );
    const input = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(input, { target: { value: "出た" } });
    fireEvent.keyDown(input, { key: "Enter" });
    view.rerender(<FreeBoardComposer onAdd={onAdd} disabled={false} pending />);
    view.rerender(
      <FreeBoardComposer
        onAdd={onAdd}
        disabled={false}
        pending={false}
        receipt={{ operationId: "op-1", noteId: "n" }}
      />,
    );
    expect(input).toHaveValue("");
  });

  it("ふきだし型の部屋では、欄の言葉を「ふきだしを書く」にする", () => {
    render(
      <FreeBoardComposer
        onAdd={vi.fn(() => "op")}
        disabled={false}
        noteStyle="bubble"
      />,
    );
    const input = screen.getByRole("textbox", { name: "ふきだしを書く" });
    expect(input).toHaveAttribute("placeholder", "ふきだしを書く");
  });
});
