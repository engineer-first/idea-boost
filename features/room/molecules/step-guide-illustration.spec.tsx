import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StartPhaseProvider } from "./skipped-steps-context";
import { StepGuideIllustration } from "./step-guide-illustration";

describe("解決策を書くステップの絵", () => {
  it("課題から始めた部屋は、決めた問いから解決策を考える絵にする", () => {
    render(<StepGuideIllustration kind="solution-purpose" alt="絵" />);
    expect(screen.getByText("決めた問い")).toBeInTheDocument();
  });

  it("アイデアから始めた部屋は、決めた問いが無いので、テーマから解決策を考える絵にする", () => {
    render(
      <StartPhaseProvider startPhase={3}>
        <StepGuideIllustration kind="solution-purpose" alt="絵" />
      </StartPhaseProvider>,
    );
    expect(screen.queryByText("決めた問い")).toBeNull();
    expect(screen.getByText("テーマ")).toBeInTheDocument();
  });
});
