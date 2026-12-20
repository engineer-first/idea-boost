import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LandingGroupingSection } from "./landing-grouping-section";
import { LandingWhySection } from "./landing-why-section";

describe("LandingWhySection", () => {
  it("問い・締め切り・決定を並べ、研究の裏づけは原典（DOI）へのリンクつきで載せる", () => {
    render(<LandingWhySection />);

    const section = screen.getByRole("region", {
      name: "なぜ、いいアイデアが出るのか。",
    });
    const cards = within(section).getAllByRole("listitem");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("問いを決めてからアイデアを出す");
    expect(cards[1]).toHaveTextContent("締め切りを決めて作業する");
    expect(cards[2]).toHaveTextContent("1 つに決めて終わる");
    for (const link of within(section).getAllByRole("link"))
      expect(link).toHaveAttribute(
        "href",
        expect.stringMatching(/^https:\/\/doi\.org\//),
      );
  });
});

describe("LandingGroupingSection", () => {
  it("/en でも、ふつうのツールの 3 手順と、寄せるだけの 1 手順を比べる", () => {
    render(<LandingGroupingSection locale="en" />);

    const section = screen.getByRole("region", {
      name: "Move notes close. They become a group.",
    });
    expect(section).toHaveTextContent("Draw a frame");
    expect(section).toHaveTextContent("Move them close");
  });
});
