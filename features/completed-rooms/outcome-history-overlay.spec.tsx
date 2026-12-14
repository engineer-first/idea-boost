import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { OutcomeHistoryRequest } from "@/features/room";

// 続きのキャンバスから、検討の経緯を全面に重ねて開く。
const request = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/features/room", async (original) => ({
  ...(await original<typeof import("@/features/room")>()),
  useOutcomeHistoryRequest: () => request.current,
}));
vi.mock("./completed-history", () => ({
  CompletedHistory: ({
    roomId,
    onUnavailable,
  }: {
    roomId: string;
    onUnavailable: (gone: { status: number }) => void;
    children?: ReactNode;
  }) => (
    <div>
      経緯 {roomId}
      <button type="button" onClick={() => onUnavailable({ status: 404 })}>
        消えた
      </button>
    </div>
  ),
}));

import { OutcomeHistoryOverlay } from "./outcome-history-overlay";

function ask(open: boolean) {
  const value: OutcomeHistoryRequest = {
    roomId: "r1",
    scenes: [
      {
        kind: "problem-grouping",
        recordedAt: null,
        status: "before-recording",
      },
    ],
    open,
    onOpenChange: vi.fn(),
  };
  request.current = value;
  return value;
}

it("頼まれたら、検討の経緯を全面に重ねて開き、閉じると知らせる", () => {
  const value = ask(true);
  render(<OutcomeHistoryOverlay />);
  const dialog = screen.getByRole("dialog", { name: "検討の経緯を見る" });
  expect(dialog).toHaveTextContent("経緯 r1");
  fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
  expect(value.onOpenChange).toHaveBeenCalledWith(false);
});

it("場面を読めなくなったら閉じる", () => {
  const value = ask(true);
  render(<OutcomeHistoryOverlay />);
  fireEvent.click(screen.getByRole("button", { name: "消えた" }));
  expect(value.onOpenChange).toHaveBeenCalledWith(false);
});

it("盤面の外や、頼まれていないときは何も出さない", () => {
  request.current = null;
  const { rerender } = render(<OutcomeHistoryOverlay />);
  expect(screen.queryByRole("dialog")).toBeNull();
  ask(false);
  rerender(<OutcomeHistoryOverlay />);
  expect(screen.queryByRole("dialog")).toBeNull();
});
