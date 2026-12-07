import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  buildRunningTimer,
  ROOM_TIMER_FIXTURE_NOW,
} from "./room-timer.fixture";
import { RoomTimerGauge } from "./room-timer-gauge";

function props() {
  return {
    timer: buildRunningTimer({ remainingMs: 150_000, durationMs: 300_000 }),
    serverOffsetMs: 0,
    now: () => ROOM_TIMER_FIXTURE_NOW,
    disabled: false,
    initialDurationMs: 300_000,
    onStart: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onExtend: vi.fn(),
    onStop: vi.fn(),
    onNext: vi.fn(),
  };
}

describe("スマホ縦のタイマーのゲージ", () => {
  it("上の段の下端と発表の案内の高さをボードに書き、外すと消す", () => {
    const root = document.createElement("div");
    root.dataset.testid = "room-board-view-root";
    root.getBoundingClientRect = () => new DOMRect(0, 0, 390, 800);
    const location = document.createElement("div");
    location.dataset.testid = "board-location-trigger";
    Object.defineProperties(location, {
      offsetWidth: { value: 120 },
      offsetHeight: { value: 36 },
    });
    location.getBoundingClientRect = () => new DOMRect(12, 44, 120, 36);
    const announcement = document.createElement("div");
    announcement.dataset.testid = "sharing-current-presenter";
    Object.defineProperty(announcement, "offsetHeight", { value: 52 });
    const headerRow = document.createElement("div");
    headerRow.dataset.testid = "board-header-row";
    headerRow.getBoundingClientRect = () => new DOMRect(12, 44, 366, 600);
    root.append(headerRow, location, announcement);
    document.body.append(root);

    const { unmount } = render(<RoomTimerGauge {...props()} />, {
      container: root.appendChild(document.createElement("div")),
    });

    expect(root.style.getPropertyValue("--board-timer-row-bottom")).toBe(
      "92px",
    );
    expect(
      root.style.getPropertyValue("--board-mobile-announcement-space"),
    ).toBe("60px");
    expect(root.style.getPropertyValue("--board-header-row-top")).toBe("44px");

    unmount();
    expect(root.style.getPropertyValue("--board-timer-row-bottom")).toBe("");
    expect(
      root.style.getPropertyValue("--board-mobile-announcement-space"),
    ).toBe("");
    expect(root.style.getPropertyValue("--board-header-row-top")).toBe("");
    root.remove();
  });
});
