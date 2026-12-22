import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  buildContinuationCards,
  buildRoomContinuation,
} from "@/contracts/canvas-continuation.fixture";
import { ContinuationCards } from "./continuation-cards";

const continuation = buildRoomContinuation({
  cards: buildContinuationCards([
    "準備が遅れる",
    "どうすれば早く始められるか",
    "前日に通知する",
  ]),
});

it("引き継いだ課題・問い・アイデアを重ねた札として出す。成果を開くと盤面に着くので、成果の画面へ戻る道は出さない", () => {
  render(<ContinuationCards continuation={continuation} noteStyle="bubble" />);
  const group = screen.getByRole("group", { name: "成果から引き継いだ決定" });
  for (const [label, content] of [
    ["課題", "準備が遅れる"],
    ["問い", "どうすれば早く始められるか"],
    ["アイデア", "前日に通知する"],
  ]) {
    const card = within(group).getByText(content).closest("[data-note-id]");
    expect(within(card as HTMLElement).getByText(label)).toBeInTheDocument();
  }
  // 札は直せない・消せない。操作の部品を出さない。
  expect(within(group).queryByRole("button")).toBeNull();
  expect(within(group).queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
});

it("採用したアイデアだけを決定のはんこ付きで、いちばん手前にほかの札より大きく出す", () => {
  render(<ContinuationCards continuation={continuation} noteStyle="sticky" />);
  const group = screen.getByRole("group", { name: "成果から引き継いだ決定" });
  const cards = [...group.querySelectorAll<HTMLElement>("[data-note-id]")];
  // 後ろから課題・問い・アイデアの順に描く（後に描いた札が手前）。
  expect(cards.map((card) => card.dataset.noteId)).toEqual([
    "continuation-1",
    "continuation-2",
    "continuation-3",
  ]);
  const [issue, question, idea] = cards;
  if (!issue || !question || !idea) throw new Error("札がありません");
  expect(idea).toHaveAttribute("data-decided", "true");
  expect(within(idea).getByRole("status", { name: "採用済み" })).toBeVisible();
  // 課題と問いは軌跡。決定の枠とはんこを付けない。
  for (const trail of [issue, question]) {
    expect(trail).not.toHaveAttribute("data-decided");
    expect(within(trail).queryByRole("status")).toBeNull();
    expect(Number.parseFloat(idea.style.width)).toBeGreaterThan(
      Number.parseFloat(trail.style.width),
    );
  }
});

it("札は白ではなく項目ごとの色にする（課題・問い・アイデアで別の色）", () => {
  render(<ContinuationCards continuation={continuation} noteStyle="sticky" />);
  const papers = [
    ...screen
      .getByRole("group", { name: "成果から引き継いだ決定" })
      .querySelectorAll<HTMLElement>('[data-slot="sticky-note-paper"]'),
  ].map((paper) => paper.style.backgroundColor);
  expect(papers).toHaveLength(3);
  expect(new Set(papers).size).toBe(3);
  for (const color of papers) expect(color).not.toBe("var(--background)");
});

it("選べるときは、決定の札を押して選び（Shift・⌘ で足す）、範囲選択で拾う鍵と選んだ印を付ける", () => {
  const onSelect = vi.fn();
  render(
    <ContinuationCards
      continuation={continuation}
      noteStyle="bubble"
      selected={new Set([2])}
      onSelect={onSelect}
    />,
  );
  const idea = screen.getByRole("button", { name: /前日に通知する/ });
  fireEvent.click(idea, { shiftKey: true, detail: 1 });
  expect(onSelect).toHaveBeenLastCalledWith(3, true, false);
  fireEvent.click(idea, { detail: 1 });
  expect(onSelect).toHaveBeenLastCalledWith(3, false, false);
  const question = screen.getByRole("button", {
    name: /どうすれば早く始められるか/,
  });
  expect(question).toHaveAttribute("aria-pressed", "true");
  expect(question.closest("[data-board-pick]")).toHaveAttribute(
    "data-board-pick",
    "decision:2",
  );
});

it("課題と問いだけに、アイデアの後ろへ集める分と広がる順（問いが先）を持たせ、置く場所は変えない", () => {
  render(<ContinuationCards continuation={continuation} noteStyle="sticky" />);
  const [issue, question, idea] = [
    ...screen
      .getByRole("group", { name: "成果から引き継いだ決定" })
      .querySelectorAll<HTMLElement>("[data-note-id]"),
  ];
  if (!issue || !question || !idea) throw new Error("札がありません");
  const center = (card: HTMLElement) =>
    Number.parseFloat(card.style.left) +
    Number.parseFloat(card.style.width) / 2;
  for (const card of [issue, question]) {
    const shift = Number.parseFloat(card.style.getPropertyValue("--gather-x"));
    expect(center(card) + shift).toBeCloseTo(center(idea));
    expect(card.style.transform).toBe("");
  }
  expect(question.style.getPropertyValue("--spread-order")).toBe("0");
  expect(issue.style.getPropertyValue("--spread-order")).toBe("1");
  expect(idea.style.getPropertyValue("--gather-x")).toBe("");
});
