import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FreeBoardHeldNote } from "./free-board-held-note";

function setup(shape: "sticky" | "bubble", content = "駅前で朝市") {
  render(
    <FreeBoardHeldNote
      noteId="held"
      content={content}
      color="pink"
      shape={shape}
      paused={false}
      disabled={false}
      onGrab={vi.fn()}
      onDrop={vi.fn(() => true)}
      onCancel={vi.fn()}
    />,
  );
  return screen.getByTestId("free-board-held-note");
}

describe("手元に置いた付箋・ふきだし", () => {
  it("残りの時間を示す縁（ゲージ）は出さない。待つ時間は利用者が知らなくてよい", () => {
    const held = setup("sticky");
    expect(held).toHaveTextContent("駅前で朝市");
    expect(held.querySelector("[data-slot='held-remaining']")).toBeNull();
    expect(held.querySelectorAll("span")).toHaveLength(1);
  });

  it("ふきだし型の部屋では、板と同じふきだしの見た目（文字に合わせた幅・作者色の枠）で待つ", () => {
    const held = setup("bubble", "あいうえおかきくけこさ");
    expect(held).toHaveAttribute("data-note-style", "bubble");
    // 板のふきだしと本文の幅をそろえるため、枠は本文の幅を削らない内側の影で描く。
    expect(held.style.width).toBe("200px");
    expect(held.style.borderWidth).toBe("");
    expect(held.style.boxShadow).toMatch(/0px 0px 0px 2px inset/);
  });
});
