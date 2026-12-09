import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildCarryover } from "@/contracts/room-protocol.fixture";
import { PhaseTransitionOverlay } from "./phase-transition-overlay";

describe("PhaseTransitionOverlay", () => {
  it("並んだ盤面と、次のフェーズの名前と、運ぶ決めた課題を見せる", () => {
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
    expect(overlay).toHaveTextContent("① 課題");
    expect(overlay).toHaveTextContent("ここから問いの盤面");
    expect(screen.getByTestId("phase-transition-carryover")).toHaveTextContent(
      "決めた課題朝の支度が間に合わない",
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
    expect(overlay).toHaveTextContent("③ アイデア");
    expect(overlay).not.toHaveTextContent("① 課題");
    expect(
      screen.queryByTestId("phase-transition-carryover"),
    ).not.toBeInTheDocument();
  });
});
