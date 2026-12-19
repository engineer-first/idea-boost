import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HiramePeek } from "./hirame-peek";

const peek = () => screen.getByTestId("hirame-peek");

describe("ステップの裏からのぞくひらめ", () => {
  it("読み上げにも操作にも出さず、のぞいている", () => {
    render(<HiramePeek away={false} />);
    expect(peek()).toHaveAttribute("aria-hidden", "true");
    expect(peek()).toHaveClass("pointer-events-none");
    expect(peek()).toHaveAttribute("data-state", "peeking");
  });

  it("話しに出ている間はここから消え、話し終えると戻ってくる", () => {
    const { rerender } = render(<HiramePeek away={false} />);
    rerender(<HiramePeek away />);
    expect(peek()).toHaveAttribute("data-state", "away");
    rerender(<HiramePeek away={false} />);
    expect(peek()).toHaveAttribute("data-state", "returning");
  });

  it("うれしいときは、のぞいたまま目だけにっこりする", () => {
    render(<HiramePeek away={false} happy />);
    expect(peek()).toHaveAttribute("data-state", "peeking");
    expect(screen.getByTestId("hirame")).toHaveAttribute("data-mood", "happy");
  });
});
