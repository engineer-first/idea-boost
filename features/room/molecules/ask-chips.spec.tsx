import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AskChips } from "./ask-chips";

const chips = [
  { key: "note:a", label: "夜も使いたい" },
  { key: "graph:b", label: "#2" },
  { key: "prd", label: "PRD" },
  { key: "outcome:map", label: "まとめマップ" },
  { key: "image:c", label: "画面 1" },
  { key: "image:d", label: "画面 2" },
  { key: "outcome:nextSteps", label: "次に試すこと" },
];

describe("AskChips", () => {
  it("選んだ物を札で並べ、多いときは残りを数でまとめる", () => {
    render(<AskChips chips={chips} onRemove={vi.fn()} />);
    const list = screen.getByRole("list", { name: "AI に渡すもの" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent("夜も使いたい");
    expect(items[3]).toHaveTextContent("まとめマップ");
    expect(items[4]).toHaveTextContent("+3");
  });

  it("札の × で 1 つずつ外す", () => {
    const onRemove = vi.fn();
    render(<AskChips chips={chips.slice(0, 2)} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: "#2 を外す" }));
    expect(onRemove).toHaveBeenCalledWith("graph:b");
  });

  it("外せないとき（置いている間）は × を押せない", () => {
    render(<AskChips chips={chips.slice(0, 1)} onRemove={vi.fn()} disabled />);
    expect(
      screen.getByRole("button", { name: "夜も使いたい を外す" }),
    ).toBeDisabled();
  });
});
