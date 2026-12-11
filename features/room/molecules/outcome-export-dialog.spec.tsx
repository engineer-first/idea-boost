import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OutcomeExportDialog } from "./outcome-export-dialog";

const outcome = { issue: "課題の例", hmw: "問いの例", idea: "アイデアの例" };

it("開くと、成果の画面と同じ保存・共有の道具を出す", () => {
  render(<OutcomeExportDialog outcome={outcome} open onOpenChange={vi.fn()} />);
  expect(
    screen.getByRole("dialog", { name: "成果を保存・共有する" }),
  ).toBeVisible();
  for (const name of [
    "SNS・チャットで共有",
    "PNGで保存",
    "テキストを保存",
    "成果をコピー",
  ])
    expect(screen.getByRole("button", { name })).toBeVisible();
});

it("閉じているときは何も出さない", () => {
  render(
    <OutcomeExportDialog
      outcome={outcome}
      open={false}
      onOpenChange={vi.fn()}
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});
