import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateRoomSectionView } from "./create-room-section-view";

it("30文字を受け付け31文字でエラーと作成不可を示す", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
  fireEvent.change(input, { target: { value: "あ".repeat(30) } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: "あ".repeat(31) } });
  expect(input).toHaveValue("あ".repeat(31));
  expect(screen.getByRole("alert")).toHaveTextContent("30文字以内");
  expect(
    screen.getByRole("button", { name: "新しいルームを作成" }),
  ).toBeDisabled();
});

it("テーマの例はプレースホルダーで示し、エラーが無い間は読み上げの説明を付けない", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
  expect(input).toHaveAttribute(
    "placeholder",
    "例：僕たちのアプリにAI機能を組み込むには",
  );
  expect(input).not.toHaveAttribute("aria-describedby");
});

it("テーマの例はそのまま入力しても文字数上限に収まる", () => {
  render(<CreateRoomSectionView onSubmit={vi.fn()} />);
  const input = screen.getByRole("textbox", { name: "テーマ（任意）" });
  const example = (input.getAttribute("placeholder") ?? "").replace(
    /^例：/,
    "",
  );
  fireEvent.change(input, { target: { value: example } });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

describe("流れの見本を選んで作る", () => {
  it("見本の欄がなければ、おすすめの課題からアイデアまでで作る", () => {
    const onSubmit = vi.fn();
    render(<CreateRoomSectionView onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("", "thorough");
  });

  it("差し込んだ欄で選んだ見本で作り、作成中は欄の中を変えられない", () => {
    const onSubmit = vi.fn();
    const picker = (
      <input
        type="radio"
        name="recipe"
        value="quick"
        aria-label="投票だけで決める"
        defaultChecked
      />
    );
    const { rerender } = render(
      <CreateRoomSectionView onSubmit={onSubmit} recipePicker={picker} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("", "quick");
    rerender(
      <CreateRoomSectionView
        pending
        onSubmit={onSubmit}
        recipePicker={picker}
      />,
    );
    expect(
      screen.getByRole("radio", { name: "投票だけで決める" }),
    ).toBeDisabled();
  });

  it("フリーボードを選ぶと、流れの見本ではなくフリーボードで作る", () => {
    const onSubmit = vi.fn();
    render(
      <CreateRoomSectionView
        onSubmit={onSubmit}
        recipePicker={<input type="hidden" name="recipe" value="free-board" />}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "新しいルームを作成" }));
    expect(onSubmit).toHaveBeenCalledWith("", "free-board");
  });
});
