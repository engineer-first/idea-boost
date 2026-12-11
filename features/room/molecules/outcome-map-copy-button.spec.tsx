import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OutcomeMapCopyButton } from "./outcome-map-copy-button";

afterEach(() => vi.useRealTimers());

function stubClipboard(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(writeText) },
  });
}

it("コピーできたら形と読み上げで知らせ、2 秒で元に戻す", async () => {
  vi.useFakeTimers();
  stubClipboard(() => Promise.resolve());
  render(<OutcomeMapCopyButton markdown="# まとめ" />);
  const button = screen.getByRole("button", { name: "Markdown でコピー" });
  await act(async () => {
    fireEvent.click(button);
  });
  expect(button).toHaveAttribute("data-copy-state", "copied");
  expect(screen.getByRole("status")).toHaveTextContent("コピーしました");
  act(() => vi.advanceTimersByTime(2000));
  expect(button).toHaveAttribute("data-copy-state", "idle");
});

it("コピーできなかったら、注意の形と読み上げで知らせる", async () => {
  stubClipboard(() => Promise.reject(new Error("denied")));
  render(<OutcomeMapCopyButton markdown="# まとめ" />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Markdown でコピー" }));
  });
  expect(
    screen.getByRole("button", { name: "Markdown でコピー" }),
  ).toHaveAttribute("data-copy-state", "failed");
  expect(screen.getByRole("status")).toHaveTextContent(
    "コピーできませんでした",
  );
});

it("中身が変わったら、前の結果を持ち越さない", async () => {
  stubClipboard(() => Promise.resolve());
  const { rerender } = render(<OutcomeMapCopyButton markdown="# まとめ" />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Markdown でコピー" }));
  });
  rerender(<OutcomeMapCopyButton markdown="# まとめ（枝あり）" />);
  expect(
    screen.getByRole("button", { name: "Markdown でコピー" }),
  ).toHaveAttribute("data-copy-state", "idle");
});
