import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SelectedNoteSheet } from "./selected-note-sheet";

function renderSheet() {
  const onMoveToGroup = vi.fn();
  const onEdit = vi.fn();
  render(
    <SelectedNoteSheet
      note={{ color: "yellow", content: "迷う付箋" }}
      groupTargets={[{ id: "g1", name: "通知の悩み", sample: "" }]}
      onMoveToGroup={onMoveToGroup}
      onEdit={onEdit}
      onClose={vi.fn()}
    />,
  );
  return { onMoveToGroup, onEdit };
}

describe("SelectedNoteSheet", () => {
  // 下の方の付箋をタップすると、指を離した所にシートが開き、同じタップの click が
  // 開いたばかりのボタンに届く。シートの中で押し始めた操作だけを受け付ける。
  it("付箋を選んだタップの click が、開いたばかりのシートのボタンに届いても動かさない", () => {
    const { onMoveToGroup, onEdit } = renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "通知の悩み" }), {
      detail: 1,
    });
    fireEvent.click(screen.getByRole("button", { name: "直す" }), {
      detail: 1,
    });
    expect(onMoveToGroup).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("シートの中で押し始めたタップと、キーボードの決定は受け付ける", () => {
    const { onMoveToGroup, onEdit } = renderSheet();
    const move = screen.getByRole("button", { name: "通知の悩み" });
    fireEvent.pointerDown(move);
    fireEvent.click(move, { detail: 1 });
    expect(onMoveToGroup).toHaveBeenCalledWith("g1");
    fireEvent.click(screen.getByRole("button", { name: "直す" }), {
      detail: 0,
    });
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("長押しで開いたときは、コメントと除外の操作を出す（案 B）", () => {
    const onComment = vi.fn();
    const onToggleExclude = vi.fn();
    const { rerender } = render(
      <SelectedNoteSheet
        note={{ color: "yellow", content: "迷う付箋" }}
        onComment={onComment}
        onToggleExclude={onToggleExclude}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "コメント" }), {
      detail: 0,
    });
    expect(onComment).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "除外する" }), {
      detail: 0,
    });
    expect(onToggleExclude).toHaveBeenCalledOnce();
    rerender(
      <SelectedNoteSheet
        note={{ color: "yellow", content: "迷う付箋" }}
        excluded
        onToggleExclude={onToggleExclude}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "除外を戻す" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "コメント" })).toBeNull();
  });
});
