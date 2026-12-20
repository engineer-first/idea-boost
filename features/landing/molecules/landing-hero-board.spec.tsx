import { cleanup, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getLandingContent } from "../logic/landing-content";
import { LandingHeroBoard } from "./landing-hero-board";

afterEach(cleanup);

describe("1 画面目の実演", () => {
  it.each(["ja", "en"] as const)(
    "%s: アプリの 5 ステップを順に並べ、困りごと・問い・案・決定を盤面に載せる",
    (locale) => {
      const { getByTestId } = render(<LandingHeroBoard locale={locale} />);
      const board = getByTestId("landing-hero-board");
      const copy = getLandingContent(locale).landingCopy;

      const steps = within(board)
        .getAllByRole("listitem", { hidden: true })
        .map((item) => item.textContent);
      expect(steps).toEqual(copy.heroDemo.steps);

      const text = board.textContent ?? "";
      const join = (phrases: readonly string[]) =>
        phrases.join(locale === "en" ? " " : "");
      expect(text).toContain(join(copy.flowStory.art.issues[0]));
      expect(text).toContain(join(copy.flow.question));
      for (const idea of copy.flowStory.art.ideas)
        expect(text).toContain(join(idea));
      expect(text).toContain(copy.flowStory.art.decided);
    },
  );

  it("参加者に AI の席を並べ、AI が書いた付箋には名前も「AI」の文言も入れず、札を付箋の外に置く", () => {
    const { getByTestId } = render(<LandingHeroBoard locale="ja" />);
    const board = getByTestId("landing-hero-board");
    // 参加者の並びの AI の席と、AI が書いた付箋の外に置く札
    const aiLabels = within(board).getAllByText("AI");
    expect(aiLabels).toHaveLength(2);
    for (const label of aiLabels) expect(label.closest("p")).toBeNull();
    const ideas = getLandingContent("ja").landingCopy.flowStory.art.ideas;
    for (const idea of ideas) {
      const note = within(board).getByText(idea[0]).closest("p");
      expect(note?.textContent).not.toMatch(/AI|ゆい|たくみ|さき/);
    }
  });

  it("飾りなので読み上げない", () => {
    const { getByTestId } = render(<LandingHeroBoard locale="ja" />);
    expect(getByTestId("landing-hero-board").getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});
