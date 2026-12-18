import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { recipeConsultationFixture } from "@/contracts/recipe-consult.fixture";
import { RecipeConsultPanel, RecipeSampleChips } from "./recipe-consult-panel";

const consultation = recipeConsultationFixture;

function renderPanel(
  props: Partial<Parameters<typeof RecipeConsultPanel>[0]> = {},
) {
  const onConsult = vi.fn();
  const onApply = vi.fn();
  render(
    <RecipeConsultPanel
      state={{ remaining: 2, consultations: [] }}
      pending={false}
      failed={false}
      disabled={false}
      applyDisabled={false}
      onConsult={onConsult}
      onApply={onApply}
      {...props}
    />,
  );
  return { onConsult, onApply };
}

describe("開始待ちで AI に流れを相談する欄", () => {
  it("どんな場面かを書いて相談でき、残りの回数を出す", () => {
    const { onConsult } = renderPanel();
    expect(screen.getByText("残り 2 回")).toBeInTheDocument();
    const consult = screen.getByRole("button", { name: "AI に相談" });
    expect(consult).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "どんな場面？" }), {
      target: { value: "高校の授業" },
    });
    fireEvent.click(consult);
    expect(onConsult).toHaveBeenCalledWith("高校の授業");
  });

  it("返事は見本のカードで出し、押すとその流れと 2軸の名前を当てる", () => {
    const { onApply } = renderPanel({
      state: { remaining: 1, consultations: [consultation] },
    });
    const card = screen.getByRole("group", { name: /投票だけで決める/ });
    expect(card).toHaveTextContent("30分");
    expect(card).toHaveTextContent("1コマで決めきれる");
    expect(card).toHaveTextContent("面白さ");
    fireEvent.click(
      screen.getAllByRole("button", { name: "この流れにする" })[0],
    );
    expect(onApply).toHaveBeenCalledWith("quick", {
      y: "面白さ",
      x: "準備の軽さ",
    });
  });

  it("失敗したときや回数を使い切ったときは、相談の入力を出さない", () => {
    renderPanel({
      state: { remaining: 0, consultations: [] },
      failed: true,
      disabled: true,
    });
    expect(screen.getByRole("status")).toHaveTextContent("見本から選んで");
    expect(
      screen.queryByRole("button", { name: "AI に相談" }),
    ).not.toBeInTheDocument();
  });

  it("回数を使い切り、返事も 1 つも無いときは、使えない欄を出さない", () => {
    const { container } = render(
      <RecipeConsultPanel
        state={{ remaining: 0, consultations: [] }}
        pending={false}
        failed={false}
        disabled={true}
        applyDisabled={false}
        onConsult={vi.fn()}
        onApply={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("返事を待つ間は考え中と出し、もう一度は送れない", () => {
    renderPanel({ pending: true, disabled: true });
    expect(screen.getByRole("status")).toHaveTextContent("考えています");
  });
});

describe("いま当たっている見本", () => {
  it("同じ見本のカードを押された形で示す", () => {
    renderPanel({
      state: { remaining: 1, consultations: [recipeConsultationFixture] },
      currentRecipeId: "quick",
    });
    const card = screen.getByRole("group", { name: /投票だけで決める/ });
    expect(
      within(card).getByRole("button", { name: "この流れにする" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
  it("相談を送れない間は、場面を書いても送らない", () => {
    const { onConsult } = renderPanel({ disabled: true });
    fireEvent.change(screen.getByRole("textbox", { name: "どんな場面？" }), {
      target: { value: "授業" },
    });
    const button = screen.getByRole("button", { name: "AI に相談" });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form") as HTMLFormElement);
    expect(onConsult).not.toHaveBeenCalled();
  });

  it("相談できる間は、入力が AI の学習に使われないことを添える", () => {
    renderPanel();
    expect(
      screen.getByText("入力は AI の学習に使われません"),
    ).toBeInTheDocument();
  });
});

describe("見本のチップ", () => {
  it("AI に相談しなくても見本から直接選べ、いま当たっている見本を押された形で示す", () => {
    const onApply = vi.fn();
    render(
      <RecipeSampleChips
        applyDisabled={false}
        currentRecipeId="quick"
        onApply={onApply}
      />,
    );
    expect(
      screen.getByRole("button", { name: /^投票だけで決める/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: /^課題からアイデアまで/ }),
    ).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: /書いて決めるだけ/ }));
    expect(onApply).toHaveBeenCalledWith("express", null);
  });

  it("相談の欄そのものには、見本のチップを持たない", () => {
    renderPanel();
    expect(
      screen.queryByRole("button", { name: /^書いて決めるだけ/ }),
    ).not.toBeInTheDocument();
  });
});
