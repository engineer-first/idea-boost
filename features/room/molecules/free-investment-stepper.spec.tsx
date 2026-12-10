import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FreeInvestmentStepper } from "./free-investment-stepper";

const B = "22222222-2222-4222-8222-222222222222";
const openCase = {
  turnIndex: 1,
  presenter: { userId: B, name: "たろう" },
  amount: 3,
  max: 15,
  remaining: 12,
  budget: 20,
};

describe("FreeInvestmentStepper", () => {
  it("今の案に入れた額と残りを見せ、$1 ずつ増減する", () => {
    const onChange = vi.fn();
    render(
      <FreeInvestmentStepper
        investCase={openCase}
        name="たろう"
        onChange={onChange}
      />,
    );
    const group = screen.getByRole("group", { name: "たろうの案に投資" });
    expect(group).toHaveTextContent("$3");
    expect(group).toHaveTextContent("残り $12");
    fireEvent.click(screen.getByRole("button", { name: "$1 増やす" }));
    expect(onChange).toHaveBeenLastCalledWith(4);
    fireEvent.click(screen.getByRole("button", { name: "$1 減らす" }));
    expect(onChange).toHaveBeenLastCalledWith(2);
  });

  it("0 より下と、入れられる上限より上には動かせない", () => {
    const { rerender } = render(
      <FreeInvestmentStepper
        investCase={{ ...openCase, amount: 0, remaining: 15 }}
        name="たろう"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "$1 減らす" })).toBeDisabled();
    rerender(
      <FreeInvestmentStepper
        investCase={{ ...openCase, amount: 15, remaining: 0 }}
        name="たろう"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "$1 増やす" })).toBeDisabled();
  });
});
