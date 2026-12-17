import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PrdCardTool } from "./prd-card-tool";

describe("PrdCardTool", () => {
  it("印は「企画」の 2 文字で見せ、読み上げでは「企画書」と呼ぶ", () => {
    const onPress = vi.fn();
    render(
      <TooltipProvider>
        <PrdCardTool buttonClassName="" side="right" onPress={onPress} />
      </TooltipProvider>,
    );
    const button = screen.getByRole("button", { name: "企画書" });
    expect(button).toHaveTextContent(/^企画$/);
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
