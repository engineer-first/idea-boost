import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NOTE_COMMENTS_PER_NOTE_MAX } from "@/contracts/note-comment";
import {
  NOTE_COMMENT_MINE_FIXTURE,
  NOTE_COMMENT_OTHERS_FIXTURE,
} from "./note-comment.fixture";
import { NoteCommentThread } from "./note-comment-thread";

const first = NOTE_COMMENT_OTHERS_FIXTURE;
const mine = NOTE_COMMENT_MINE_FIXTURE;

it("コメントを書いた順に並べ、書き手の手がかりを出さない", () => {
  render(<NoteCommentThread comments={[first, mine]} canWrite />);
  const items = within(
    screen.getByRole("list", { name: "コメント" }),
  ).getAllByRole("listitem");
  expect(items.map((item) => item.textContent)).toEqual([
    "通学中の話です",
    "週 3 回くらい",
  ]);
  // 名前・アイコン・時刻は出さない（本文と、自分の分の消すボタンだけ）。
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(items[0]?.querySelector("time")).toBeNull();
});

it("自分のコメントにだけ消すボタンを出し、押すとそのコメントを消す", () => {
  const onDelete = vi.fn();
  render(
    <NoteCommentThread comments={[first, mine]} canWrite onDelete={onDelete} />,
  );
  const buttons = screen.getAllByRole("button", { name: "コメントを消す" });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0] as HTMLElement);
  expect(onDelete).toHaveBeenCalledWith(mine.id);
});

it("書いて Enter で送り、欄を空にする", () => {
  const onAdd = vi.fn();
  render(<NoteCommentThread comments={[]} canWrite onAdd={onAdd} />);
  const input = screen.getByRole("textbox", { name: "コメントを書く" });
  fireEvent.change(input, { target: { value: "  補足です  " } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onAdd).toHaveBeenCalledWith("補足です");
  expect(input).toHaveValue("");
});

it("変換中の Enter と Shift+Enter では送らない", () => {
  const onAdd = vi.fn();
  render(<NoteCommentThread comments={[]} canWrite onAdd={onAdd} />);
  const input = screen.getByRole("textbox", { name: "コメントを書く" });
  fireEvent.change(input, { target: { value: "ほそく" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  expect(onAdd).not.toHaveBeenCalled();
});

it("空白だけでは送れない", () => {
  const onAdd = vi.fn();
  render(<NoteCommentThread comments={[]} canWrite onAdd={onAdd} />);
  const input = screen.getByRole("textbox", { name: "コメントを書く" });
  const send = screen.getByRole("button", { name: "コメントを送る" });
  expect(send).toBeDisabled();
  fireEvent.change(input, { target: { value: "   " } });
  expect(send).toBeDisabled();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onAdd).not.toHaveBeenCalled();
});

it("書けない所では、読むだけにして欄と消すボタンを出さない", () => {
  render(<NoteCommentThread comments={[first, mine]} canWrite={false} />);
  expect(screen.getByText("週 3 回くらい")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "コメントを消す" }),
  ).not.toBeInTheDocument();
});

it("1 枚の上限まで書かれた付箋には、欄の代わりに上限を伝える", () => {
  const full = Array.from({ length: NOTE_COMMENTS_PER_NOTE_MAX }, (_, i) => ({
    id: `33333333-3333-4333-8333-${String(i).padStart(12, "0")}`,
    body: `補足 ${i}`,
    createdAt: "2026-12-15T03:00:00.000Z",
  }));
  render(<NoteCommentThread comments={full} canWrite />);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.getByText("コメントは 50 件までです")).toBeInTheDocument();
});
