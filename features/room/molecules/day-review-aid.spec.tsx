import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { useWritingAidDraft } from "../logic/use-writing-aid-draft";
import { DayReviewAid } from "./day-review-aid";

type Note = { id: string; content: string };
let settle: (result: "saved" | "failed" | "saved-without-reply") => void;

// 盤面の代わりに、付箋の保存の返事と一覧を持つ。
function Harness({ onAdd }: { onAdd: (content: string) => void }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [content, setContent] = useState("");
  const [pending, setPending] = useState(false);
  const [receipt, setReceipt] = useState<{
    operationId: string;
    noteId: string;
  }>();
  settle = (result) => {
    setPending(false);
    if (result !== "failed") setNotes([...notes, { id: "note-1", content }]);
    if (result === "saved")
      setReceipt({ operationId: "op-1", noteId: "note-1" });
  };
  const draft = useWritingAidDraft({
    draftKey: "1",
    disabled: false,
    notes,
    pending,
    receipt,
    onAdd: (text) => {
      onAdd(text);
      setContent(text);
      setPending(true);
      return "op-1";
    },
  });
  return (
    <>
      <DayReviewAid draft={draft} />
      <input aria-label="ほかの欄" />
    </>
  );
}

async function writeNote() {
  const user = userEvent.setup();
  const onAdd = vi.fn();
  render(<Harness onAdd={onAdd} />);
  await user.click(screen.getByRole("button", { name: "1日をふり返る" }));
  await user.click(screen.getByRole("button", { name: "昼" }));
  await user.click(screen.getByRole("button", { name: "待った" }));
  await user.type(
    screen.getByRole("textbox", { name: "昼、何を待った？" }),
    "列が長い",
  );
  return { user, onAdd };
}

it("人が書いた文だけを付箋にし、保存できたら次を選べる", async () => {
  const { user, onAdd } = await writeNote();
  await user.keyboard("{Enter}");
  expect(onAdd).toHaveBeenCalledExactlyOnceWith("列が長い");

  await act(async () => settle("saved"));
  expect(screen.queryByRole("textbox", { name: /昼/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "昼" })).toHaveFocus();
});

it("保存できなかったら、書いた文を残してもう一度貼れる", async () => {
  const { user, onAdd } = await writeNote();
  await user.click(screen.getByRole("button", { name: "貼る" }));
  await act(async () => settle("failed"));

  expect(screen.getByRole("textbox", { name: /昼/ })).toHaveValue("列が長い");
  await user.click(screen.getByRole("button", { name: "貼る" }));
  expect(onAdd).toHaveBeenCalledTimes(2);
});

it("場面を選び直しても、閉じて開き直しても、書きかけを消さない", async () => {
  const { user, onAdd } = await writeNote();
  await user.click(screen.getByRole("button", { name: "夜" }));
  await user.click(screen.getByRole("button", { name: "迷った" }));
  expect(screen.getByRole("textbox", { name: /夜/ })).toHaveValue("列が長い");

  await user.click(screen.getByRole("button", { name: "閉じる" }));
  expect(screen.queryByRole("textbox", { name: /夜/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "1日をふり返る" }));
  expect(screen.getByRole("textbox", { name: /夜/ })).toHaveValue("列が長い");
  expect(onAdd).not.toHaveBeenCalled();
});

it("返事だけ届かず一覧に付箋があるときは、二重に貼らせない", async () => {
  const { user } = await writeNote();
  await user.click(screen.getByRole("button", { name: "貼る" }));
  await act(async () => settle("saved-without-reply"));
  await user.click(screen.getByRole("button", { name: "待った" }));
  expect(screen.getByRole("textbox", { name: "昼、何を待った？" })).toHaveValue(
    "",
  );
});

it("保存を待つ間に選び直しても、貼った文を残さず、選び直した所とほかの欄を邪魔しない", async () => {
  const { user } = await writeNote();
  await user.click(screen.getByRole("button", { name: "貼る" }));
  await user.click(screen.getByRole("button", { name: "夜" }));
  await user.click(screen.getByRole("button", { name: "迷った" }));
  const other = screen.getByRole("textbox", { name: "ほかの欄" });
  await user.click(other);
  await act(async () => settle("saved"));

  expect(
    screen.getByRole("textbox", { name: "夜、何と何で迷った？" }),
  ).toHaveValue("");
  expect(other).toHaveFocus();
});

it("保存を待つ間に同じ場面の別のことを選んだら、書く所からフォーカスを外さない", async () => {
  const { user } = await writeNote();
  await user.click(screen.getByRole("button", { name: "貼る" }));
  await user.click(screen.getByRole("button", { name: "迷った" }));
  await act(async () => settle("saved"));
  const next = screen.getByRole("textbox", { name: "昼、何と何で迷った？" });
  expect(next).toHaveFocus();
  expect(next).toHaveValue("");
});
