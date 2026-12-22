import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { expect, it } from "vitest";
import { Toaster, useToasterCardLook } from "./sonner";

function Board() {
  useToasterCardLook();
  return null;
}

it("盤面にいる間だけ通知を札の形にし、離れると元の形へ戻す", async () => {
  const board = (inside: boolean) => (
    <>
      <Toaster />
      {inside ? <Board /> : null}
    </>
  );
  const view = render(board(false));
  act(() => {
    toast("付箋を消しました", { duration: Number.POSITIVE_INFINITY });
  });
  const item = (await screen.findByText("付箋を消しました")).closest(
    "[data-sonner-toast]",
  );
  expect(item).not.toHaveClass("!rounded-2xl");
  view.rerender(board(true));
  expect(item).toHaveClass("!rounded-2xl");
  // 置き場は変えない。
  expect(item).toHaveAttribute("data-y-position", "bottom");
  expect(item).toHaveAttribute("data-x-position", "right");
  view.rerender(board(false));
  expect(item).not.toHaveClass("!rounded-2xl");
  act(() => {
    toast.dismiss();
  });
});
