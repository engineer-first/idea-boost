import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GraphCard } from "@/contracts/outcome-graph";
import type { GraphEditOutcome } from "../logic/use-outcome-graph";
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
    const onEdit = vi.fn(async () => "saved" as const);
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
    expect(onEdit).toHaveBeenCalledWith("一覧・詳細・予約", null);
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
        onEdit={async () => "failed"}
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

  describe("直している間にほかの人が直していた", () => {
    const text = (edited: string, editedAt: number) => ({ edited, editedAt });
    function open(
      ...outcomes: (GraphEditOutcome | Promise<GraphEditOutcome>)[]
    ) {
      const onEdit =
        vi.fn<
          (body: string, seen: number | null) => Promise<GraphEditOutcome>
        >();
      for (const outcome of outcomes)
        onEdit.mockImplementationOnce(async () => outcome);
      const dialog = (edited?: ReturnType<typeof text>) => (
        <GraphAnswerDialog
          readable={{
            card: {
              ...card,
              answer: card.answer ? { ...card.answer, ...edited } : null,
            },
            number: 1,
          }}
          open
          onOpenChange={vi.fn()}
          onEdit={onEdit}
        />
      );
      const { rerender } = render(dialog());
      fireEvent.click(screen.getByRole("button", { name: "直す" }));
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "自分の文" },
      });
      return {
        onEdit,
        // 直している間の読み直し。
        arrive: (body: string, at: number) => rerender(dialog(text(body, at))),
        save: () =>
          act(async () =>
            fireEvent.click(screen.getByRole("button", { name: "保存" })),
          ),
      };
    }

    it("書いた文を残したまま今の文を見せ、もう一度保存すると差し替える", async () => {
      const { onEdit, arrive, save } = open("conflict", "saved");
      arrive("ほかの人の文", 9);
      await save();
      // 途中で読み直しが届いても、見ていた文は直し始めたときのもの。
      expect(onEdit).toHaveBeenLastCalledWith("自分の文", null);
      expect(screen.getByRole("alert")).toHaveTextContent("先に直しました");
      expect(screen.getByText("ほかの人の文")).toBeVisible();
      expect(screen.getByRole("textbox")).toHaveValue("自分の文");
      await save();
      expect(onEdit).toHaveBeenLastCalledWith("自分の文", 9);
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("知らせの後の保存が失敗したら、今の文を出したまま失敗も知らせる", async () => {
      const { arrive, save } = open("conflict", "failed");
      arrive("ほかの人の文", 9);
      await save();
      await save();
      expect(
        screen.getAllByRole("alert").map((alert) => alert.textContent),
      ).toEqual([
        expect.stringContaining("先に直しました"),
        expect.stringContaining("直せませんでした"),
      ]);
      expect(screen.getByText("ほかの人の文")).toBeVisible();
    });

    it("知らせの後にまた別の人が直したら、その文は見たことにせず、もう一度知らせる", async () => {
      const { onEdit, arrive, save } = open("conflict", "conflict", "saved");
      arrive("2 人目の文", 9);
      await save();
      arrive("3 人目の文", 12);
      await save();
      expect(onEdit).toHaveBeenLastCalledWith("自分の文", 9);
      expect(screen.getByText("3 人目の文")).toBeVisible();
      await save();
      expect(onEdit).toHaveBeenLastCalledWith("自分の文", 12);
    });

    it("保存の返事の前にやめたら、後から届いた結果を次に直すときへ持ち越さない", async () => {
      let answer: (outcome: GraphEditOutcome) => void = () => {};
      const { onEdit, arrive, save } = open(
        new Promise<GraphEditOutcome>((resolve) => {
          answer = resolve;
        }),
        "saved",
      );
      await save();
      fireEvent.click(screen.getByRole("button", { name: "やめる" }));
      arrive("ほかの人の文", 9);
      await act(async () => answer("conflict"));
      fireEvent.click(screen.getByRole("button", { name: "直す" }));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("textbox")).toHaveValue("ほかの人の文");
      await save();
      expect(onEdit).toHaveBeenLastCalledWith("ほかの人の文", 9);
    });
  });
});
