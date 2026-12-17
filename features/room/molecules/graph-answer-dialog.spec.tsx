import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GraphCard } from "@/contracts/outcome-graph";
import { GraphAnswerDialog } from "./graph-answer-dialog";

const card: GraphCard = {
  id: "a1000000-0000-4000-8000-000000000001",
  kind: "prompt",
  parents: ["outcome"],
  instruction: "画面を 3 つ",
  answer: {
    body: "一覧・詳細・チャット",
    model: null,
    answeredAt: 1,
    mine: true,
  },
  x: 0,
  y: 0,
  createdAt: 1,
  mine: true,
};

describe("GraphAnswerDialog", () => {
  it("「直す」で AI の回答を人が直せ、直した文を出す", async () => {
    const onEdit = vi.fn(async () => true);
    const { rerender } = render(
      <GraphAnswerDialog
        readable={{ card, number: 1 }}
        open
        onOpenChange={vi.fn()}
        onEdit={onEdit}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "直す" }));
    const field = screen.getByRole("textbox", { name: "回答を直す" });
    expect(field).toHaveValue("一覧・詳細・チャット");
    fireEvent.change(field, { target: { value: "一覧・詳細・予約" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(onEdit).toHaveBeenCalledWith("一覧・詳細・予約");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    rerender(
      <GraphAnswerDialog
        readable={{
          card: {
            ...card,
            answer: card.answer
              ? { ...card.answer, edited: "一覧・詳細・予約" }
              : null,
          },
          number: 1,
        }}
        open
        onOpenChange={vi.fn()}
        onEdit={onEdit}
      />,
    );
    expect(screen.getByText("一覧・詳細・予約")).toBeVisible();
    expect(screen.queryByText("一覧・詳細・チャット")).toBeNull();
  });

  it("直せなかったら知らせ、書いた文は残す。直せない所では「直す」を出さない", async () => {
    const { unmount } = render(
      <GraphAnswerDialog
        readable={{ card, number: 1 }}
        open
        onOpenChange={vi.fn()}
        onEdit={async () => false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "直す" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "直した" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("直せません");
    expect(screen.getByRole("textbox")).toHaveValue("直した");
    unmount();
    render(
      <GraphAnswerDialog
        readable={{ card, number: 1 }}
        open
        onOpenChange={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "直す" })).toBeNull();
  });
});
