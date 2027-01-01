import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { OTHER_INDUSTRIES } from "../logic/other-industries-content";
import { useWritingAidDraft } from "../logic/use-writing-aid-draft";
import { OtherIndustriesAid } from "./other-industries-aid";

const onAdd = vi.fn((_content: string) => "op-1");
const { worlds } = appJa.otherIndustries;

let save: () => void;

function Harness() {
  const [state, setState] = useState<"none" | "pending" | "saved">("none");
  save = () => setState("saved");
  const draft = useWritingAidDraft({
    draftKey: "3",
    disabled: false,
    notes: state === "saved" ? [{ id: "note-1", content: "返却箱を置く" }] : [],
    pending: state === "pending",
    receipt:
      state === "saved" ? { operationId: "op-1", noteId: "note-1" } : undefined,
    onAdd: (content) => {
      setState("pending");
      return onAdd(content);
    },
  });
  return <OtherIndustriesAid draft={draft} />;
}

it("業界を選ぶと工夫が 1 つ出て、替えても書きかけが残り、人が書いた文だけを付箋にする", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(
    screen.getByRole("button", { name: "ほかの業界の工夫を見る" }),
  );
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "図書館" }));
  const note = screen.getByRole("textbox", {
    name: "自分たちの問いでやるなら？",
  });
  expect(note).toHaveFocus();
  // 選ぶと書く欄へ移るので、見ている事実を欄の説明として読み上げる。
  expect(note).toHaveAccessibleDescription(worlds.library.facts.f1);
  await user.type(note, "返却箱を置く");

  // 続けて見られるよう、押した所からフォーカスを動かさない。最後まで見たら最初へ戻る。
  const more = screen.getByRole("button", { name: "ほかの事実" });
  const facts = Object.values(worlds.library.facts);
  for (const fact of [...facts, facts[0]]) {
    expect(screen.getByText(fact)).toBeVisible();
    await user.click(more);
    expect(more).toHaveFocus();
  }
  // 見ている業界を押し直しても、事実は最初へ戻らない。
  await user.click(screen.getByRole("button", { name: "図書館" }));
  expect(screen.getByText(facts[1])).toBeVisible();

  await user.click(screen.getByRole("button", { name: "空港" }));
  expect(screen.getByText(worlds.airport.facts.f1)).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("返却箱を置く");
  await user.click(screen.getByRole("button", { name: "貼る" }));
  expect(onAdd).toHaveBeenCalledExactlyOnceWith("返却箱を置く");

  // 保存できたら、続けて書けるよう空の欄へ戻す。
  await act(async () => save());
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(screen.getByRole("textbox")).toHaveFocus();
});

it("どの業界の事実も、日本語と英語で同じ数だけある", () => {
  for (const messages of [appJa, appEn])
    for (const { id, facts } of OTHER_INDUSTRIES)
      expect(Object.keys(messages.otherIndustries.worlds[id].facts)).toEqual(
        facts,
      );
});

it("選ぶ前は、業界だけを並べる", async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(
    screen.getByRole("button", { name: "ほかの業界の工夫を見る" }),
  );
  const sheet = screen.getByRole("region", { name: "ほかの業界の工夫を見る" });
  expect(
    within(sheet)
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter(Boolean),
  ).toEqual(["回転寿司", "遊園地", "RPG", "空港", "図書館", "薬局"]);
});
