// YouTube から来た人のトップ。1 画面目の入口だけを 2 つの道に替え、ほかは今の LP のままにする。
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { LANDING_FROM_VIDEO } from "@/contracts/landing-test";
import { readHomeReturnState } from "@/lib/room-client/home-return-state";
import { landingCopy } from "../logic/landing-copy";
import { getLandingEntry } from "../logic/landing-entry";
import { getLandingVariant } from "../logic/landing-variants";
import { LandingView } from "./landing-view";

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

function renderView(header: string | null) {
  return render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
      variant={getLandingVariant(header)}
    />,
  );
}

it("付箋の代わりに「今すぐ試す」と「1人でデモを見る」を出し、見出しは変えない", () => {
  renderView(LANDING_FROM_VIDEO);
  const start = screen.getByRole("link", { name: "今すぐ試す" });
  const demo = screen.getByRole("link", { name: "1人でデモを見る" });
  expect(start).toHaveAttribute("href", "/login?next=%2Fhome");
  expect(demo).toHaveAttribute("href", "/login?next=%2Fdemo");
  // トップにはもともと start の印があるので、分けて数える。
  expect(start).toHaveAttribute("data-analytics-cta", "video-start");
  expect(demo).toHaveAttribute("data-analytics-cta", "video-demo");
  expect(screen.queryByRole("textbox", { name: /困/ })).toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    landingCopy.heading.join(""),
  );
  start.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(start);
  expect(readHomeReturnState().choice).toBe("quick");
});

it("ほかの人のトップには 2 つの道を出さない", () => {
  renderView(null);
  expect(screen.queryByRole("link", { name: "今すぐ試す" })).toBeNull();
  expect(screen.queryByRole("link", { name: "1人でデモを見る" })).toBeNull();
});
