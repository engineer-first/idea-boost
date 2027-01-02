import { render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { describe, expect, it, vi } from "vitest";
import type { TimerState } from "@/contracts/room-protocol";
import {
  buildEndedTimer,
  buildPausedTimer,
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
  it.each<[string, TimerState]>([
    ["始めた", { status: "idle" }],
    [
      "再開した",
      buildPausedTimer({ remainingMs: 300_000, durationMs: 300_000 }),
    ],
    ["時間切れの後に足した", buildEndedTimer()],
  ])(
    "開いてしばらくたってから%s最初の 1 コマから、残り時間を出す",
    (_name, before) => {
      const shown: (string | null)[] = [];
      let current = ROOM_TIMER_FIXTURE_NOW;
      const now = () => current;
      // 画面に描くたびに、出ている文を控える（後から直っても、途中の 1 コマを見逃さない）。
      const view = (timer: TimerState) => (
        <Profiler
          id="timer"
          onRender={() => shown.push(screen.getByRole("timer").textContent)}
        >
          <RoomTimerGauge {...props()} now={now} timer={timer} />
        </Profiler>
      );
      const { rerender } = render(view(before));
      current += 38_000;
      shown.length = 0;
      rerender(view(buildRunningTimer({ now: current })));
      expect(new Set(shown)).toEqual(new Set(["05:00"]));
    },
  );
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
