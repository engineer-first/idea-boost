import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { OutcomeCanvasEntry } from "./outcome-canvas-entry";

it("③ AI と PRD を作る段から、カードを組み立てるキャンバスへ移れる", () => {
  render(<OutcomeCanvasEntry href="/completed-rooms/room/graph" />);
  expect(
    screen.getByRole("heading", { name: "AI と PRD を作る" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "キャンバスで組み立てる" }),
  ).toHaveAttribute("href", "/completed-rooms/room/graph");
});
