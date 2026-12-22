import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { buildCarryover } from "@/contracts/room-protocol.fixture";
import { PhaseTransitionOverlay } from "./phase-transition-overlay";

const DECIDED_ID = "33333333-3333-4333-8333-333333333333";

// 移る元の盤面の写し（PhaseTransitionStage が置く）を、引く途中の大きさで置く。
function placeBoardCopy(note: DOMRect): HTMLElement {
  const board = document.createElement("div");
  board.dataset.phaseTransitionCopy = "";
  board.getBoundingClientRect = () => new DOMRect(100, 50, 200, 400);
  const decided = document.createElement("article");
  decided.dataset.noteId = DECIDED_ID;
  decided.getBoundingClientRect = () => note;
  decided.animate = vi.fn();
  board.append(decided);
  document.body.append(board);
  onTestFinished(() => board.remove());
  return decided;
}

describe("PhaseTransitionOverlay", () => {
  it("決めた付箋があった所から、その大きさで運び始め、元の付箋は消して 2 枚に見せない", async () => {
    const decided = placeBoardCopy(new DOMRect(120, 90, 80, 60));
    render(
      <PhaseTransitionOverlay
        from={1}
        to={2}
        carryover={buildCarryover({ noteId: DECIDED_ID })}
        getLandingRect={() => new DOMRect(12, 60, 132, 36)}
      />,
    );
    const { style } = screen.getByTestId("phase-transition-overlay");
    await waitFor(() =>
      expect(style.getPropertyValue("--start-width")).toBe("24cqw"),
    );
    expect(style.getPropertyValue("--start-x")).toBe("6cqw");
    expect(style.getPropertyValue("--start-y")).toBe("6cqh");
    expect(style.getPropertyValue("--start-height")).toBe("9cqh");
    expect(decided.animate).toHaveBeenCalledOnce();
  });

  it("決めた付箋が画面の外にあったときは、盤面の真ん中から運ぶ", async () => {
    const decided = placeBoardCopy(new DOMRect(400, 90, 80, 60));
    render(
      <PhaseTransitionOverlay
        from={1}
        to={2}
        carryover={buildCarryover({ noteId: DECIDED_ID })}
      />,
    );
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(
      screen
        .getByTestId("phase-transition-overlay")
        .style.getPropertyValue("--start-width"),
    ).toBe("");
    expect(decided.animate).not.toHaveBeenCalled();
  });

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
