import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TimerClockFace } from "./timer-clock-face";

function face() {
  return screen.getByTestId("clock");
}

describe("TimerClockFace", () => {
  it("経過した分を線の色、残りを渡した色で円に塗り、針を経過の角度へ回す", () => {
    render(
      <TimerClockFace
        testIdPrefix="clock"
        status="running"
        elapsedDegrees={90}
        color="var(--ib-color-primary)"
      />,
    );
    const background = screen
      .getByTestId("clock-disk")
      .style.getPropertyValue("background");
    expect(background).toContain("var(--ib-color-line) 0deg 90deg");
    expect(background).toContain("var(--ib-color-primary) 90deg 360deg");
    expect(screen.getByTestId("clock-hand")).toHaveStyle({
      transform: "rotate(90deg)",
    });
    expect(face()).toHaveAttribute("data-status", "running");
    expect(screen.queryByTestId("clock-icon")).toBeNull();
  });

  it("未開始は針を出さず再生の印、一時停止は針と再生の印を出す", () => {
    const { rerender } = render(
      <TimerClockFace
        testIdPrefix="clock"
        status="idle"
        elapsedDegrees={0}
        color="var(--ib-color-primary)"
      />,
    );
    expect(screen.queryByTestId("clock-hand")).toBeNull();
    expect(screen.getByTestId("clock-icon")).toHaveAttribute(
      "data-icon",
      "play",
    );
    rerender(
      <TimerClockFace
        testIdPrefix="clock"
        status="paused"
        elapsedDegrees={180}
        color="var(--ib-color-primary)"
      />,
    );
    expect(screen.getByTestId("clock-hand")).toBeInTheDocument();
    expect(screen.getByTestId("clock-icon")).toHaveAttribute(
      "data-icon",
      "play",
    );
  });

  it("時間切れは針を出さず、始め直せるなら再生、そうでなければ戻す印にする", () => {
    const { rerender } = render(
      <TimerClockFace
        testIdPrefix="clock"
        status="ended"
        elapsedDegrees={360}
        color="var(--ib-color-primary)"
      />,
    );
    expect(screen.queryByTestId("clock-hand")).toBeNull();
    expect(screen.getByTestId("clock-icon")).toHaveAttribute(
      "data-icon",
      "reset",
    );
    rerender(
      <TimerClockFace
        testIdPrefix="clock"
        status="ended"
        restartable
        elapsedDegrees={360}
        color="var(--ib-color-primary)"
      />,
    );
    expect(screen.getByTestId("clock-icon")).toHaveAttribute(
      "data-icon",
      "play",
    );
  });

  it("時間を渡すと輪の中に数字を出し、迫った段階を属性で持つ", () => {
    render(
      <TimerClockFace
        testIdPrefix="clock"
        status="running"
        elapsedDegrees={330}
        color="var(--ib-color-danger)"
        label="00:30"
        urgency="half"
      />,
    );
    expect(face()).toContainElement(screen.getByTestId("clock-duration"));
    expect(screen.getByTestId("clock-duration")).toHaveTextContent("00:30");
    expect(face()).toHaveAttribute("data-urgency", "half");
  });
});
