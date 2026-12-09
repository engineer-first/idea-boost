// 解説の動画は、最初はサムネイルと題だけを出し、押したときに初めて YouTube のプレーヤーを読み込む。
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

import { TEAM_VIDEOS } from "../logic/team-videos";
import { GuideVideoCard } from "./guide-video-card";

afterEach(() => {
  cleanup();
  captureAnalyticsEvent.mockClear();
  window.history.replaceState(null, "", "/");
});

const short = TEAM_VIDEOS.find((video) => video.format === "short");
if (!short) throw new Error("Shorts が要る");

it("押すまではプレーヤーを読み込まず、遅延読み込みのサムネイルと題だけを出す", () => {
  const { container } = render(<GuideVideoCard video={short} locale="ja" />);
  expect(container.querySelector("iframe")).toBeNull();
  const image = container.querySelector("img");
  expect(image).toHaveAttribute(
    "src",
    `https://i.ytimg.com/vi/${short.id}/hqdefault.jpg`,
  );
  expect(image).toHaveAttribute("loading", "lazy");
  expect(screen.getByText(short.title)).toBeInTheDocument();
});

it("サムネイルを押すと、その場で Cookie を置かない埋め込みのプレーヤーで再生し、押した動画を数える", () => {
  window.history.replaceState(null, "", "/guides/how-might-we");
  const { container } = render(<GuideVideoCard video={short} locale="ja" />);
  fireEvent.click(
    screen.getByRole("button", { name: `「${short.title}」を再生` }),
  );
  const frame = container.querySelector("iframe");
  expect(frame?.getAttribute("src")).toMatch(
    new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${short.id}\\?`),
  );
  expect(frame?.getAttribute("src")).toContain("autoplay=1");
  expect(frame).toHaveAttribute("title", short.title);
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("video_clicked", {
    video: short.id,
    action: "play",
    page: "guide",
    guide: "how-might-we",
  });
});

it("YouTube で開くリンクを出し、押した動画を数える", () => {
  window.history.replaceState(null, "", "/guides");
  render(<GuideVideoCard video={short} locale="ja" />);
  const link = screen.getByRole("link", {
    name: `「${short.title}」を YouTube で開く`,
  });
  expect(link).toHaveAttribute(
    "href",
    `https://www.youtube.com/shorts/${short.id}`,
  );
  expect(link).toHaveAttribute("target", "_blank");
  fireEvent.click(link);
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("video_clicked", {
    video: short.id,
    action: "open",
    page: "guides",
  });
});
