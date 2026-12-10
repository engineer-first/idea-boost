import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ActivePhaseTransition } from "../logic/use-phase-transition";
import { PhaseTransitionStage } from "./phase-transition-stage";

function Board({ label }: { label: string }) {
  return (
    <div data-testid="board">
      <p id="board-title">{label}</p>
      <input type="radio" name="tool" defaultChecked aria-label="道具" />
    </div>
  );
}

const transition = (
  overrides: Partial<ActivePhaseTransition> = {},
): ActivePhaseTransition => ({
  from: 1,
  to: 2,
  key: 1,
  reduced: false,
  ...overrides,
});

describe("PhaseTransitionStage", () => {
  it("移る間は、同じ盤面の要素を移る先の枠に置き、移る元の枠に切り替わる直前の盤面の写しを置く", () => {
    const view = render(
      <PhaseTransitionStage transition={null}>
        <Board label="課題の盤面" />
      </PhaseTransitionStage>,
    );
    const board = screen.getByTestId("board");
    const stage = view.container.querySelector<HTMLElement>(
      "[data-phase-transition-stage]",
    );
    expect(stage).toHaveAttribute("data-phase-transition-stage", "idle");

    view.rerender(
      <PhaseTransitionStage transition={transition()}>
        <Board label="問いの盤面" />
      </PhaseTransitionStage>,
    );

    // 本物の盤面は作り直さず、新しい内容のまま移る先に置く。
    expect(screen.getByTestId("board")).toBe(board);
    expect(board).toHaveTextContent("問いの盤面");
    expect(stage).toHaveAttribute("data-phase-transition-stage", "active");
    expect(stage).toHaveAttribute("data-from", "1");
    expect(stage).toHaveAttribute("data-to", "2");
    // 写しは見せるだけの絵で、操作・読み上げ・検索の対象にしない。
    const fromFrame = stage?.querySelector<HTMLElement>('[data-role="from"]');
    expect(fromFrame).toHaveTextContent("課題の盤面");
    expect(fromFrame).toHaveAttribute("aria-hidden", "true");
    expect(fromFrame).toHaveAttribute("inert");
    expect(fromFrame?.querySelector("[data-testid]")).toBeNull();
    expect(fromFrame?.querySelector("[id]")).toBeNull();
    expect(fromFrame?.querySelector("[name]")).toBeNull();
    // 写しの radio が本物の選択を奪わない。
    expect(screen.getByRole("radio", { name: "道具" })).toBeChecked();

    view.rerender(
      <PhaseTransitionStage transition={null}>
        <Board label="問いの盤面" />
      </PhaseTransitionStage>,
    );

    expect(screen.getByTestId("board")).toBe(board);
    expect(stage).toHaveAttribute("data-phase-transition-stage", "idle");
    expect(stage?.querySelector('[data-role="from"]')).toBeNull();
  });

  it("視差効果を減らす設定では盤面を動かさず、写しも作らない", () => {
    const view = render(
      <PhaseTransitionStage transition={null}>
        <Board label="課題の盤面" />
      </PhaseTransitionStage>,
    );

    view.rerender(
      <PhaseTransitionStage transition={transition({ reduced: true })}>
        <Board label="問いの盤面" />
      </PhaseTransitionStage>,
    );

    const stage = view.container.querySelector<HTMLElement>(
      "[data-phase-transition-stage]",
    );
    expect(stage).toHaveAttribute("data-phase-transition-stage", "idle");
    expect(stage?.querySelector('[data-role="from"]')).toBeNull();
  });
});
