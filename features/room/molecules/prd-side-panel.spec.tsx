import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PrdSidePanel } from "./prd-side-panel";

describe("PrdSidePanel", () => {
  it("× で横の欄を閉じられる（盤面の札は残る）", () => {
    const onClose = vi.fn();
    const onViewChange = vi.fn();
    render(
      <PrdSidePanel onViewChange={onViewChange} onClose={onClose}>
        <p>本文</p>
      </PrdSidePanel>,
    );
    fireEvent.click(screen.getByRole("button", { name: "横の欄を閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onViewChange).not.toHaveBeenCalled();
  });
});
