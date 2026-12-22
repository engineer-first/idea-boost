import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RoomOutcomeView } from "./room-outcome-view";

it("成果の持ち帰り操作と同じ画面でAI振り返りを表示する", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      authorized
      reflection={<button type="button">AIと振り返る</button>}
    />,
  );
  expect(
    screen.getByRole("button", { name: "AIと振り返る" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "テキストを保存" }),
  ).toBeInTheDocument();
  // AI の道具は、保存の操作の下の「次の一歩と検証の道具」に折りたたむ。
  expect(
    screen
      .getByRole("button", { name: "テキストを保存" })
      .compareDocumentPosition(
        screen.getByRole("button", { name: "AIと振り返る" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "AIと振り返る" }).closest("details"),
  ).toContainElement(screen.getByText("次の一歩と検証の道具"));
});

it("AI の区画があっても、アイデア → 決めた課題 → 問いを開かずに上から順に見せる", () => {
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題の本文", hmw: "問いの本文", idea: "案の本文" }}
      authorized
      reflection={<button type="button">AIと振り返る</button>}
    />,
  );
  const decisions = screen.getByRole("region", { name: "アイデア" });
  const issue = within(decisions).getAllByText("課題の本文")[0];
  const hmw = within(decisions).getAllByText("問いの本文")[0];
  const idea = within(decisions).getAllByText("案の本文")[0];
  for (const node of [issue, hmw, idea]) {
    expect(node).toBeVisible();
    expect(node.closest("details")).toBeNull();
  }
  expect(
    idea.compareDocumentPosition(issue) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    issue.compareDocumentPosition(hmw) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByText("課題・問いを見返す")).not.toBeInTheDocument();
});

it("課題や問いを決めずに進んだ部屋では、無いものの欄を出さない", () => {
  const { rerender } = render(
    <RoomOutcomeView
      outcome={{ issue: null, hmw: "問いの本文", idea: "案の本文" }}
      authorized
    />,
  );
  const decisions = () => screen.getByRole("region", { name: "アイデア" });
  expect(within(decisions()).queryByText("決定した課題")).toBeNull();
  expect(within(decisions()).getAllByText("決定した問い")[0]).toBeVisible();
  rerender(
    <RoomOutcomeView
      outcome={{ issue: null, hmw: null, idea: "案の本文" }}
      authorized
    />,
  );
  expect(within(decisions()).queryByText("決定した課題")).toBeNull();
  expect(within(decisions()).queryByText("決定した問い")).toBeNull();
  expect(within(decisions()).getAllByText("案の本文")[0]).toBeVisible();
});

it("認可済み再訪では作業用接続なしで全文コピーでき、ボードへ戻る操作を出さない", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      connected={false}
      authorized
      onBackToBoard={undefined}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  expect(writeText).toHaveBeenCalledWith(
    expect.stringContaining("3. 採用したアイデア\n案"),
  );
  expect(
    screen.queryByRole("button", { name: "ボードへ戻る" }),
  ).not.toBeInTheDocument();
});

it("認可済み再訪でもコピー成功の案内と記録本文を維持する", async () => {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
  const schedulePrompt = vi.fn();
  const cancelPrompt = vi.fn();
  render(
    <RoomOutcomeView
      outcome={{ issue: "課題", hmw: "問い", idea: "案" }}
      authorized
      connected={false}
      onExportSuccess={schedulePrompt}
      onExportFailure={cancelPrompt}
      feedbackPrompt={<p>フィードバックの案内</p>}
    >
      <section aria-label="完了ルームの記録">共有時の記録</section>
    </RoomOutcomeView>,
  );
  expect(cancelPrompt).not.toHaveBeenCalled();
  expect(
    screen.getByRole("region", { name: "完了ルームの記録" }),
  ).toBeVisible();
  expect(screen.getByText("フィードバックの案内")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  await screen.findByText(/コピーしました/);
  expect(schedulePrompt).toHaveBeenCalledOnce();
});
