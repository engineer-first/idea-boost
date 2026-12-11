import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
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

it("引き継いだ課題・問い・アイデアを決定の札として出し、元の成果の画面へ戻れる", () => {
  render(<ContinuationCards continuation={continuation} noteStyle="bubble" />);
  const group = screen.getByRole("group", { name: "成果から引き継いだ決定" });
  for (const [label, content] of [
    ["課題", "準備が遅れる"],
    ["問い", "どうすれば早く始められるか"],
    ["アイデア", "前日に通知する"],
  ]) {
    const card = within(group).getByText(content).closest("[data-note-id]");
    expect(card).toHaveAttribute("data-decided", "true");
    expect(within(card as HTMLElement).getByText(label)).toBeInTheDocument();
  }
  // 札は直せない・消せない。操作の部品を出さない。
  expect(within(group).queryByRole("button")).toBeNull();
  expect(within(group).queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("link", { name: "成果の画面へ" })).toHaveAttribute(
    "href",
    `/completed-rooms/${continuation.originRoomId}?view=page`,
  );
});
