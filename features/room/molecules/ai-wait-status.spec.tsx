import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiWaitStatus } from "./ai-wait-status";

describe("AI を待つ間の文言", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("何をしているかの短い文を順に切り替え、最後の文で止まる", () => {
    const { container: status } = render(
      <AiWaitStatus stages={["渡しました", "書いています", "まだです"]} />,
    );
    expect(status).toHaveTextContent("渡しました");
    act(() => vi.advanceTimersByTime(4000));
    expect(status).toHaveTextContent("書いています");
    act(() => vi.advanceTimersByTime(8000));
    expect(status).toHaveTextContent("まだです");
    act(() => vi.advanceTimersByTime(60000));
    expect(status).toHaveTextContent("まだです");
  });
});
