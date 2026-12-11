import { render, screen } from "@testing-library/react";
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
