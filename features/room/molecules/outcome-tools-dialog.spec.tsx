import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { expect, it, vi } from "vitest";
import { OutcomeToolsDialog } from "./outcome-tools-dialog";

it("成果の画面の節の名前で開き、渡された中身を出す", () => {
  render(
    <OutcomeToolsDialog open onOpenChange={vi.fn()}>
      <p>中身</p>
    </OutcomeToolsDialog>,
  );
  expect(
    screen.getByRole("dialog", { name: "次の一歩と検証の道具" }),
  ).toHaveTextContent("中身");
});

function Draft({ onUnmount }: { onUnmount: () => void }) {
  useEffect(() => onUnmount, [onUnmount]);
  return <input aria-label="書きかけ" />;
}

it("閉じても中身を外さず、開き直すと書きかけや進行中の状態がそのまま残る", () => {
  const unmounted = vi.fn();
  const { rerender } = render(
    <OutcomeToolsDialog open onOpenChange={vi.fn()}>
      <Draft onUnmount={unmounted} />
    </OutcomeToolsDialog>,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "書きかけ" }), {
    target: { value: "途中の文" },
  });
  rerender(
    <OutcomeToolsDialog open={false} onOpenChange={vi.fn()}>
      <Draft onUnmount={unmounted} />
    </OutcomeToolsDialog>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(unmounted).not.toHaveBeenCalled();
  rerender(
    <OutcomeToolsDialog open onOpenChange={vi.fn()}>
      <Draft onUnmount={unmounted} />
    </OutcomeToolsDialog>,
  );
  expect(screen.getByRole("textbox", { name: "書きかけ" })).toHaveValue(
    "途中の文",
  );
});
