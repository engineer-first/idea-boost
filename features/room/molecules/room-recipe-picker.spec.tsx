import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RoomRecipePicker } from "./room-recipe-picker";

// 作成の欄と同じく、フォームの radio（name="recipe"）で選んだ見本を送る。
function renderPicker(
  onSubmit: (name: string, recipe: unknown) => void = vi.fn(),
  disabled = false,
) {
  render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit("", new FormData(event.currentTarget).get("recipe"));
      }}
    >
      <RoomRecipePicker name="recipe" disabled={disabled} />
      <button type="submit">作る</button>
    </form>,
  );
}

// 見本の一覧は「変える」でダイアログを開き、「この流れにする」で閉じる。
function open() {
  fireEvent.click(screen.getByRole("button", { name: /流れを変える/ }));
}
function done() {
  fireEvent.click(screen.getByRole("button", { name: "この流れにする" }));
}

describe("流れの見本を選んで作る", () => {
  it("最初は選んだ見本を 1 行で出し、「変える」で一覧を広げる", () => {
    const onSubmit = vi.fn();
    renderPicker(onSubmit);
    const toggle = screen.getByRole("button", { name: /流れを変える/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("じっくり");
    expect(toggle).toHaveTextContent("80分");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(onSubmit).toHaveBeenCalledWith("", "thorough");
    open();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("radio", { name: /さっと/ }));
    done();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("さっと");
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(onSubmit).toHaveBeenLastCalledWith("", "quick");
  });

  it("何も選ばなければ、おすすめのじっくり（80分）で作る", () => {
    const onSubmit = vi.fn();
    renderPicker(onSubmit);
    open();
    expect(screen.getByRole("radio", { name: /じっくり/ })).toBeChecked();
    expect(
      screen.getByRole("radio", { name: /じっくり/ }),
    ).toHaveAccessibleName(expect.stringContaining("80分"));
    done();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(onSubmit).toHaveBeenCalledWith("", "thorough");
  });

  it("時間で絞ると、収まる見本だけを出していちばん長いものを選び、その見本で作る", () => {
    const onSubmit = vi.fn();
    renderPicker(onSubmit);
    open();
    fireEvent.click(screen.getByRole("button", { name: "30分" }));
    expect(screen.getByRole("button", { name: "30分" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getAllByRole("radio").map((radio) => radio.getAttribute("value")),
    ).toEqual(["quick", "express", "free-board"]);
    expect(screen.getByRole("radio", { name: /さっと/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /ちょこっと/ }));
    done();
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(onSubmit).toHaveBeenCalledWith("", "express");
    open();

    // もう一度押すと絞り込みを外す。
    fireEvent.click(screen.getByRole("button", { name: "30分" }));
    // フリーボードは時間を決めないので、絞っても最後に残る。
    expect(screen.getAllByRole("radio")).toHaveLength(5);
  });

  it("場面で絞ると合う見本だけを出し、合う見本がなくなる時間は押せない", () => {
    renderPicker();
    open();
    fireEvent.click(screen.getByRole("button", { name: "新しい企画" }));
    expect(
      screen.getAllByRole("radio").map((radio) => radio.getAttribute("value")),
    ).toEqual(["thorough", "balanced", "free-board"]);
    expect(screen.getByRole("button", { name: "60分" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "30分" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "15分" })).toBeDisabled();
  });

  it("作成中は見本も絞り込みも変えられない", () => {
    renderPicker(vi.fn(), true);
    expect(screen.getByRole("button", { name: /流れを変える/ })).toBeDisabled();
  });

  it("流れを決めずにフリーボードでも作れ、閉じた欄にもフリーボードと出る", () => {
    const onSubmit = vi.fn();
    renderPicker(onSubmit);
    open();
    fireEvent.click(screen.getByRole("radio", { name: /フリーボード/ }));
    expect(screen.getByRole("radio", { name: /じっくり/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "フリーボードにする" }));
    const toggle = screen.getByRole("button", { name: /流れを変える/ });
    expect(toggle).toHaveTextContent("フリーボード");
    expect(toggle).not.toHaveTextContent("分");
    fireEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(onSubmit).toHaveBeenCalledWith("", "free-board");
  });

  it("フリーボードを選んだ後に時間で絞ると、時間の決まった見本を選び直す", () => {
    const onSubmit = vi.fn();
    renderPicker(onSubmit);
    open();
    fireEvent.click(screen.getByRole("radio", { name: /フリーボード/ }));
    fireEvent.click(screen.getByRole("button", { name: "30分" }));
    expect(screen.getByRole("radio", { name: /さっと/ })).toBeChecked();
  });
});
