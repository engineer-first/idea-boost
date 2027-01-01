import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { getLandingContent } from "../logic/landing-content";
import { getLandingEntry } from "../logic/landing-entry";
import { LandingJourney } from "./landing-journey";

afterEach(cleanup);

it.each(["ja", "en"] as const)(
  "%s: 盤面を旅する形にできると分かる前は、5 場面の題と文・付箋を全部見せ、始めるボタンへつなぐ",
  (locale) => {
    const entry = getLandingEntry(false, undefined, locale);
    const { container } = render(
      <LandingJourney locale={locale} entry={entry} hero={null} />,
    );
    const copy = getLandingContent(locale).landingCopy;
    const items = within(
      screen.getByRole("region", {
        name: copy.stepsHeading.join(locale === "en" ? " " : ""),
      }),
    ).getAllByRole("listitem");
    expect(items).toHaveLength(copy.flowStory.scenes.length);
    copy.flowStory.scenes.forEach((scene, index) => {
      expect(
        within(items[index]).getByRole("heading", { name: scene.title }),
      ).toBeInTheDocument();
      expect(within(items[index]).getByText(scene.line)).toBeInTheDocument();
    });
    const text = container.textContent ?? "";
    for (const idea of copy.flowStory.art.ideas)
      expect(text).toContain(idea.join(locale === "en" ? " " : ""));
    expect(screen.getByRole("link", { name: entry.label })).toHaveAttribute(
      "href",
      entry.href,
    );
  },
);

it("目次は 8 つの止まり場所を場面の名前で並べ、今いる所だけに印を付ける。A/B の変種では 1 つ目も画面の見出しにそろえる", () => {
  render(
    <LandingJourney
      entry={getLandingEntry(false)}
      heading={["アイデアが出ない", "会議に。"]}
      hero={null}
    />,
  );
  const stops = within(screen.getByRole("navigation")).getAllByRole("button");
  expect(stops).toHaveLength(8);
  expect(stops[0]).toHaveAccessibleName("アイデアが出ない会議に。");
  expect(stops[0]).toHaveAttribute("aria-current", "step");
  for (const stop of stops.slice(1))
    expect(stop).not.toHaveAttribute("aria-current");
});
