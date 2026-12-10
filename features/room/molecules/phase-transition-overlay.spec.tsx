import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildCarryover } from "@/contracts/room-protocol.fixture";
import { PhaseTransitionOverlay } from "./phase-transition-overlay";

describe("PhaseTransitionOverlay", () => {
  it("次のフェーズに移ったことを読み上げ、運ぶ決めた課題を見せる", () => {
    render(
      <PhaseTransitionOverlay
        from={1}
        to={2}
        carryover={buildCarryover({ content: "朝の支度が間に合わない" })}
      />,
    );
    const overlay = screen.getByTestId("phase-transition-overlay");
    expect(overlay).toHaveAttribute("data-motion", "full");
    expect(screen.getByRole("status")).toHaveTextContent(
      "問いのフェーズの盤面に移りました",
    );
    expect(screen.getByTestId("phase-transition-carryover")).toHaveTextContent(
      "決めた課題朝の支度が間に合わない",
    );
  });

  it("決めた物を、次の盤面で本物の決定の欄が出る位置と大きさへ運ぶ", () => {
    render(
      <PhaseTransitionOverlay
        from={1}
        to={2}
        carryover={buildCarryover()}
        getLandingRect={() => new DOMRect(12, 60, 200, 154)}
      />,
    );

    const overlay = screen.getByTestId("phase-transition-overlay");
    expect(overlay.style.getPropertyValue("--landing-screen-x")).toBe("12px");
    expect(overlay.style.getPropertyValue("--landing-screen-y")).toBe("60px");
    expect(overlay.style.getPropertyValue("--landing-screen-width")).toBe(
      "200px",
    );
    expect(overlay.style.getPropertyValue("--landing-screen-height")).toBe(
      "154px",
    );
  });

  it("決めた物が無ければ運ぶカードを出さない", () => {
    render(<PhaseTransitionOverlay from={2} to={3} />);
    expect(
      screen.queryByTestId("phase-transition-carryover"),
    ).not.toBeInTheDocument();
  });

  it("視差効果を減らす設定では、盤面の絵を出さずフェーズ名だけにする", () => {
    render(
      <PhaseTransitionOverlay
        from={2}
        to={3}
        reduced
        carryover={buildCarryover({ phase: 2 })}
      />,
    );
    const overlay = screen.getByTestId("phase-transition-overlay");
    expect(overlay).toHaveAttribute("data-motion", "reduced");
    expect(overlay).toHaveTextContent("アイデア");
    expect(
      screen.queryByTestId("phase-transition-carryover"),
    ).not.toBeInTheDocument();
  });
});
