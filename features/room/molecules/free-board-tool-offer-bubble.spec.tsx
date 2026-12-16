import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FreeBoardToolOfferBubble } from "./free-board-tool-offer-bubble";

describe("FreeBoardToolOfferBubble", () => {
  it("案が増えたら投票を差し出し、押すと投票の道具を開く", () => {
    const onTake = vi.fn();
    render(
      <FreeBoardToolOfferBubble
        offer="vote"
        noteCount={8}
        onTake={onTake}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "案が8枚出たね。そろそろ1つ選ぶ？",
    );
    fireEvent.click(screen.getByRole("button", { name: "投票" }));
    expect(onTake).toHaveBeenCalledWith("vote");
  });

  it("閉じるボタンで引っ込められる", () => {
    const onClose = vi.fn();
    render(
      <FreeBoardToolOfferBubble
        offer="write"
        noteCount={0}
        onTake={vi.fn()}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("差し出す道具が無いときは、何も出さない", () => {
    render(
      <FreeBoardToolOfferBubble
        offer={null}
        noteCount={3}
        onTake={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
