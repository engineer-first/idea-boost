import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hint } from "./tooltip";

describe("Hint", () => {
  it("TooltipProvider の外でも、Tab で移るとヒントを出す", () => {
    render(
      <Hint label="複製">
        <button type="button" aria-label="複製" />
      </Hint>,
    );
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => screen.getByRole("button", { name: "複製" }).focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent("複製");
  });

  it("名前と違う文は、開いていない間も説明として読み上げに渡す", () => {
    render(
      <Hint label="発表を終えて共有を完了します">
        <button type="button">次の人へ</button>
      </Hint>,
    );
    expect(
      screen.getByRole("button", { name: "次の人へ" }),
    ).toHaveAccessibleDescription("発表を終えて共有を完了します");
  });

  it("文が付いたり外れたりしても、ボタンを作り直さない", () => {
    const view = (label?: string) => (
      <Hint label={label}>
        <button type="button">決定</button>
      </Hint>
    );
    const { rerender } = render(view());
    const before = screen.getByRole("button", { name: "決定" });
    expect(before).not.toHaveAttribute("title");
    rerender(view("確定を取り消す"));
    expect(screen.getByRole("button", { name: "決定" })).toBe(before);
  });
});
