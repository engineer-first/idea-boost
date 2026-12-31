import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage } from "@/contracts/room-protocol";
import { useNearNoteSearch } from "./use-near-note-search";

const NOTE = "33333333-3333-4333-8333-333333333333";

function setup(connected = true) {
  const sent: ClientMessage[] = [];
  const view = renderHook(() =>
    useNearNoteSearch({
      send: (message) => {
        if (connected) sent.push(message);
        return connected;
      },
    }),
  );
  const answer = (index: number, noteIds: string[]) => {
    const request = sent[index];
    if (request.type !== "note:search-near") throw new Error(request.type);
    act(() => {
      view.result.current.applyMessage({
        type: "note:search-near:result",
        requestId: request.requestId,
        noteIds,
      });
    });
  };
  return { ...view, sent, answer, find: view.result.current.find };
}

describe("useNearNoteSearch", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("打った言葉だけを送り、自分の頼みへの返事だけを受け取る", async () => {
    const { sent, answer, find } = setup();
    const first = find(" 電源 ");
    const second = find("充電");
    expect(sent[0]).toEqual({
      type: "note:search-near",
      requestId: expect.any(String),
      query: "電源",
    });
    answer(1, []);
    answer(0, [NOTE]);
    expect(await first).toEqual([NOTE]);
    expect(await second).toEqual([]);
  });

  it("返事が来ない・切れている・長すぎる言葉は、見つからないのと同じにする", async () => {
    const waiting = setup().find("電源");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await waiting).toEqual([]);
    expect(await setup(false).find("電源")).toEqual([]);
    const long = setup();
    expect(await long.find("あ".repeat(51))).toEqual([]);
    expect(long.sent).toEqual([]);
  });
});
