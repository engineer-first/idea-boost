import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BranchDraftNote } from "./branch-draft-note";

function setup(sent = true) {
  const onConfirm = vi.fn(() => sent);
  const onCancel = vi.fn();
  render(
    <BranchDraftNote
      color="yellow"
      shape="sticky"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  const textbox = screen.getByRole("textbox");
  return { onConfirm, onCancel, textbox };
}

describe("BranchDraftNote", () => {
  it("出たときから付箋の中で書ける（案内の文は出さない）", () => {
    const { textbox } = setup();
    expect(textbox).toHaveFocus();
    expect(textbox).not.toHaveAttribute("placeholder");
  });

  it("Enter で確定して兄弟へ、Tab で確定して子へ進む", () => {
    const enter = setup();
    fireEvent.change(enter.textbox, { target: { value: " 焼きそば " } });
    fireEvent.keyDown(enter.textbox, { key: "Enter" });
    expect(enter.onConfirm).toHaveBeenCalledWith("焼きそば", "sibling");
  });

  it("Tab で確定して子へ進む", () => {
    const { textbox, onConfirm } = setup();
    fireEvent.change(textbox, { target: { value: "屋台" } });
    const allowed = fireEvent.keyDown(textbox, { key: "Tab" });
    expect(allowed).toBe(false);
    expect(onConfirm).toHaveBeenCalledWith("屋台", "child");
  });

  it("Shift+Enter は改行で、確定しない", () => {
    const { textbox, onConfirm } = setup();
    fireEvent.change(textbox, { target: { value: "1行目" } });
    fireEvent.keyDown(textbox, { key: "Enter", shiftKey: true });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("変換中の Enter では確定しない", () => {
    const { textbox, onConfirm } = setup();
    fireEvent.change(textbox, { target: { value: "やきそば" } });
    fireEvent.keyDown(textbox, { key: "Enter", isComposing: true });
    fireEvent.keyDown(textbox, { key: "Enter", keyCode: 229 });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("書いてから Esc を押したら、確定だけして先へは進まない（書いた文を捨てない）", () => {
    const esc = setup();
    fireEvent.change(esc.textbox, { target: { value: "書きかけ" } });
    fireEvent.keyDown(esc.textbox, { key: "Escape" });
    expect(esc.onConfirm).toHaveBeenCalledExactlyOnceWith("書きかけ", null);
    expect(esc.onCancel).not.toHaveBeenCalled();
  });

  it("空のまま Esc を押したら捨てる", () => {
    const { textbox, onConfirm, onCancel } = setup();
    fireEvent.keyDown(textbox, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("空のまま Enter・外を押したら捨てる", () => {
    const { textbox, onConfirm, onCancel } = setup();
    fireEvent.keyDown(textbox, { key: "Enter" });
    fireEvent.blur(textbox);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it("書いてから外を押したら、確定だけして先へは進まず、押した先を奪わない", () => {
    const { textbox, onConfirm } = setup();
    fireEvent.change(textbox, { target: { value: "模擬店" } });
    fireEvent.pointerDown(document.body);
    fireEvent.blur(textbox);
    expect(onConfirm).toHaveBeenCalledWith("模擬店", null, { stay: true });
  });

  it("空のまま外を押したら、押した先を奪わずに捨てる", () => {
    const { textbox, onCancel } = setup();
    fireEvent.pointerDown(document.body);
    fireEvent.blur(textbox);
    expect(onCancel).toHaveBeenCalledWith({ stay: true });
  });

  it("外を押さずにフォーカスが行き先なく外れたら、1 回だけ閉じずに取り戻す", () => {
    const { textbox, onConfirm, onCancel } = setup();
    textbox.blur();
    expect(textbox).toHaveFocus();
    // 2 回目は取り戻さない（画面と取り合わない）。空なので捨てる。
    textbox.blur();
    expect(onCancel).toHaveBeenCalledWith({ stay: true });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("画面がほかの欄やダイアログへフォーカスを移したら、取り返さない", () => {
    const { textbox, onCancel } = setup();
    const other = document.createElement("button");
    document.body.append(other);
    other.focus();
    expect(other).toHaveFocus();
    expect(onCancel).toHaveBeenCalledWith({ stay: true });
    expect(textbox).not.toHaveFocus();
    other.remove();
  });

  it("送れなかったら書いた文を残し、もう一度 Enter で送り直せる", () => {
    const { textbox, onConfirm } = setup(false);
    fireEvent.change(textbox, { target: { value: "模擬店" } });
    fireEvent.keyDown(textbox, { key: "Enter" });
    expect(textbox).toHaveValue("模擬店");
    fireEvent.keyDown(textbox, { key: "Enter" });
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("書きかけで使えるキーを、読み上げに伝える", () => {
    const { textbox } = setup();
    expect(textbox).toHaveAttribute("aria-keyshortcuts", "Enter Tab Escape");
  });

  it("確定は 1 回だけ（Enter の後の blur で二重に送らない）", () => {
    const { textbox, onConfirm } = setup();
    fireEvent.change(textbox, { target: { value: "模擬店" } });
    fireEvent.keyDown(textbox, { key: "Enter" });
    fireEvent.blur(textbox);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
