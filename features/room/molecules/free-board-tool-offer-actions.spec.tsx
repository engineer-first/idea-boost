import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  FreeBoardToolOfferActions,
  useFreeBoardToolOfferMessage,
} from "./free-board-tool-offer-actions";

describe("FreeBoardToolOfferActions", () => {
  it("案が増えたら投票を差し出す一言にし、押すと投票の道具を開く", () => {
    const { result } = renderHook(() =>
      useFreeBoardToolOfferMessage("vote", 8),
    );
    expect(result.current).toBe("案が8枚出たね。そろそろ1つ選ぶ？");
    const onTake = vi.fn();
    render(
      <FreeBoardToolOfferActions
        offer="vote"
        onTake={onTake}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "投票" }));
    expect(onTake).toHaveBeenCalledWith("vote");
  });

  it("閉じるボタンで引っ込められる", () => {
    const onClose = vi.fn();
    render(
      <FreeBoardToolOfferActions
        offer="write"
        onTake={vi.fn()}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("差し出す道具が無いときは、一言を出さない", () => {
    const { result } = renderHook(() => useFreeBoardToolOfferMessage(null, 3));
    expect(result.current).toBeNull();
  });
});
