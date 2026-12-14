import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getLandingContent } from "../logic/landing-content";
import { LandingFlowStory, sceneAt } from "./landing-flow-story";

afterEach(cleanup);

describe("sceneAt", () => {
  it("留まる区間を 5 等分して場面を決め、範囲の外は端の場面にする", () => {
    expect(sceneAt(-0.3)).toBe(0);
    expect(sceneAt(0)).toBe(0);
    expect(sceneAt(0.19)).toBe(0);
    expect(sceneAt(0.21)).toBe(1);
    expect(sceneAt(0.99)).toBe(4);
    expect(sceneAt(1.4)).toBe(4);
    expect(sceneAt(Number.NaN)).toBe(0);
  });
});

it.each(["ja", "en"] as const)(
  "%s: 留まるボードにできると分かる前は、5 場面の題と文を全部見せる",
  (locale) => {
    const story = getLandingContent(locale).landingCopy.flowStory;
    const { container } = render(<LandingFlowStory locale={locale} />);
    const section = screen.getByRole("region");
    expect(section).toHaveAttribute("data-stage", "off");
    for (const [index, scene] of story.scenes.entries()) {
      const item = container.querySelector(`#landing-scene-${index + 1}`);
      if (!(item instanceof HTMLElement)) throw new Error("場面がない");
      expect(item).toHaveAttribute("data-active", "true");
      expect(within(item).getByRole("heading", { level: 3 })).toHaveTextContent(
        scene.title,
      );
      expect(within(item).getByText(scene.line)).toBeInTheDocument();
    }
    expect(
      container.querySelectorAll("[data-testid='landing-flow-art']"),
    ).toHaveLength(5);
  },
);

it("目次の 5 行は、それぞれの場面へのリンクになる", () => {
  render(<LandingFlowStory locale="ja" />);
  const story = getLandingContent("ja").landingCopy.flowStory;
  const toc = screen.getAllByRole("list")[0];
  const links = within(toc).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual(
    story.scenes.map((scene) => scene.title),
  );
  links.forEach((link, index) => {
    expect(link).toHaveAttribute("href", `#landing-scene-${index + 1}`);
  });
});

it("場面の題は、何番目かと全体の数を見た目で示し、読み上げは番号と題だけにする", () => {
  const { container } = render(<LandingFlowStory locale="ja" />);
  const story = getLandingContent("ja").landingCopy.flowStory;
  story.scenes.forEach((scene, index) => {
    const item = container.querySelector(`#landing-scene-${index + 1}`);
    if (!(item instanceof HTMLElement)) throw new Error("場面がない");
    const heading = within(item).getByRole("heading", { level: 3 });
    const total = heading.querySelector("[aria-hidden='true']");
    expect(total).toHaveTextContent(`/${story.scenes.length}`);
    expect(heading).toHaveAccessibleName(`${index + 1} ${scene.title}`);
  });
});

it("節の見出しは留まるボードの外に置き、場面が始まる前に 1 回だけ見せる", () => {
  const { container } = render(<LandingFlowStory locale="ja" />);
  const heading = screen.getByRole("heading", { level: 2 });
  const stage = container.querySelector("[data-flow-stage]");
  expect(stage).not.toBeNull();
  expect(stage?.contains(heading)).toBe(false);
});

it("目次の印は、済んだ場面・今の場面・まだの場面を見分けられる", () => {
  render(<LandingFlowStory locale="ja" />);
  const toc = screen.getAllByRole("list")[0];
  const states = within(toc)
    .getAllByRole("link")
    .map((link) => link.getAttribute("data-state"));
  expect(states).toEqual(["current", "next", "next", "next", "next"]);
});

it("場面は今の場面より前か後かを持ち、進むときと戻るときで入ってくる向きを逆にできる", () => {
  const { container } = render(<LandingFlowStory locale="ja" />);
  const places = [1, 2, 3, 4, 5].map((n) =>
    container.querySelector(`#landing-scene-${n}`)?.getAttribute("data-place"),
  );
  expect(places).toEqual(["current", "after", "after", "after", "after"]);
});
