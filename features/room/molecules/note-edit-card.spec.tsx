import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NoteEditCard } from "./note-edit-card";

function setup() {
  const props = {
    noteId: "note-1",
    color: "yellow" as const,
    initialContent: "元の本文",
    onDraftChange: vi.fn(),
    onDraftCompositionStart: vi.fn(),
    onDraftCompositionEnd: vi.fn(),
    onDone: vi.fn(),
  };
  const view = render(<NoteEditCard {...props} />);
  const editor = screen.getByRole("textbox", { name: "付箋を直す" });
  return { ...view, props, editor };
}

describe("NoteEditCard", () => {
  it("開くと本文の最後にフォーカスし、完了で直した本文を渡す", () => {
    const { props, editor } = setup();
    expect(editor).toHaveFocus();
    fireEvent.change(editor, { target: { value: "直した本文" } });
    expect(props.onDraftChange).toHaveBeenLastCalledWith(
      "note-1",
      "直した本文",
    );
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    expect(props.onDone).toHaveBeenCalledWith("直した本文");
  });

  it("Escape は取り消しではなく完了として扱う", () => {
    const { props, editor } = setup();
    fireEvent.change(editor, { target: { value: "直した本文" } });
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(props.onDone).toHaveBeenCalledWith("直した本文");
  });

  it("変換中に完了を押すと、変換が確定してから完了する", () => {
    const { props, editor } = setup();
    fireEvent.compositionStart(editor);
    fireEvent.change(editor, { target: { value: "なおし" } });
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    expect(props.onDone).not.toHaveBeenCalled();
    fireEvent.change(editor, { target: { value: "直し" } });
    fireEvent.compositionEnd(editor);
    expect(props.onDraftCompositionEnd).toHaveBeenCalledWith("note-1", "直し");
    expect(props.onDone).toHaveBeenCalledWith("直し");
  });

  it("変換中のまま外れると、下書きの変換を終わらせて本文を残す", () => {
    const { props, editor, unmount } = setup();
    fireEvent.compositionStart(editor);
    fireEvent.change(editor, { target: { value: "なおし" } });
    unmount();
    expect(props.onDraftCompositionEnd).toHaveBeenCalledWith(
      "note-1",
      "なおし",
    );
    expect(props.onDone).not.toHaveBeenCalled();
  });
});
