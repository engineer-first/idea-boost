import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AutoGroupButton } from "./auto-group-button";

const base = {
  status: "ready" as const,
  reason: null,
  pending: false,
  connected: true,
  onApply: vi.fn(),
};

describe("AutoGroupButton", () => {
  it("押すと当てはめを頼む", () => {
    const onApply = vi.fn();
    render(<AutoGroupButton {...base} onApply={onApply} />);
    fireEvent.click(screen.getByRole("button", { name: "AI でグループ分け" }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("準備中でも押せて、準備中であることを形と説明で伝える", () => {
    const onApply = vi.fn();
    render(<AutoGroupButton {...base} status="computing" onApply={onApply} />);
    const button = screen.getByRole("button", { name: "AI でグループ分け" });
    expect(button).toHaveAccessibleDescription(/準備しています/);
    expect(screen.getByTestId("auto-group-spinner")).toBeInTheDocument();
    fireEvent.click(button);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("押した後は結果が届くまで押せない", () => {
    render(<AutoGroupButton {...base} pending />);
    const button = screen.getByRole("button", { name: "AI でグループ分け" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("AI を使えないときは押せず、理由を説明する", () => {
    render(
      <AutoGroupButton {...base} status="unavailable" reason="disabled" />,
    );
    const button = screen.getByRole("button", { name: "AI でグループ分け" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/この環境では AI を使いません/);
  });

  it("前回失敗していたら、押せばもう一度試すことを伝える", () => {
    render(<AutoGroupButton {...base} status="failed" />);
    expect(
      screen.getByRole("button", { name: "AI でグループ分け" }),
    ).toHaveAccessibleDescription(/もう一度試します/);
  });

  it("AI を使う環境では、入力が AI の学習に使われないことを添え、AI を使わない環境では添えない", () => {
    const { unmount } = render(<AutoGroupButton {...base} />);
    expect(screen.getByText("AI の学習に使われません")).toBeInTheDocument();
    unmount();
    render(
      <AutoGroupButton {...base} status="unavailable" reason="disabled" />,
    );
    expect(
      screen.queryByText("AI の学習に使われません"),
    ).not.toBeInTheDocument();
  });
});
