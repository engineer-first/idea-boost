import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LandingMottoSection } from "./landing-motto-section";

describe("LandingMottoSection", () => {
  it("「Idea Boost のモットー」の見出しの下に、声の大きい人に流されないための 3 つの流儀を、防ぐ問題と組で並べる", () => {
    render(<LandingMottoSection />);

    const section = screen.getByRole("region", {
      name: "Idea Boost のモットー",
    });
    expect(
      within(section).getByRole("heading", { level: 2 }),
    ).toHaveTextContent(/^Idea Boost のモットー$/);
    expect(section).toHaveTextContent("声の大きい人に、流されない。");
    const cards = within(section).getAllByRole("listitem");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent("個人で書き出してから共有する");
    expect(cards[0]).toHaveTextContent("誰かの意見に引っ張られない");
    expect(cards[2]).toHaveTextContent("自分だけで投票する");
    expect(cards[2]).toHaveTextContent("人の票に流されない");
  });

  it("/en では英語で並べる", () => {
    render(<LandingMottoSection locale="en" />);

    const section = screen.getByRole("region", { name: "The Idea Boost way" });
    expect(within(section).getAllByRole("listitem")[0]).toHaveTextContent(
      "Write alone, then share",
    );
  });
});
