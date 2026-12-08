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
  const context = screen.getByText("課題・問いを見返す").closest("details");
  expect(context).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("課題・問いを見返す"));
  expect(within(context as HTMLElement).getByText("問い")).toBeVisible();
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
