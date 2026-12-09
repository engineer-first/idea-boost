import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useIdeaMapSettings } from "./use-idea-map-settings";

const notify = vi.hoisted(() => ({ error: vi.fn(), recovered: vi.fn() }));

function snapshot(ideaMapSettings?: IdeaMapSettings): ServerMessage {
  return {
    type: "snapshot",
    notes: [],
    members: [],
    phase: { kind: "lobby" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
    ...(ideaMapSettings === undefined ? {} : { ideaMapSettings }),
  };
}

const CUSTOM: IdeaMapSettings = {
  axisLabels: { y: "効果", x: "手軽さ" },
  background: "cross",
};

function setup() {
  const send = vi.fn((_message: ClientMessage) => true);
  const hook = renderHook(
    (props: { ideaMapSettings: IdeaMapSettings; connected: boolean }) =>
      useIdeaMapSettings({
        ...props,
        blocked: false,
        send,
        onFailure: notify.error,
        onRecovered: notify.recovered,
      }),
    {
      initialProps: {
        ideaMapSettings: DEFAULT_IDEA_MAP_SETTINGS,
        connected: true,
      },
    },
  );
  return { send, ...hook };
}

beforeEach(() => {
  notify.error.mockClear();
  notify.recovered.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("2軸マップの設定の変更", () => {
  it("設定を扱えるサーバーにつながるまで変えられない", () => {
    const { result } = setup();
    expect(result.current.disabled).toBe(true);
    act(() => {
      result.current.applyMessage(snapshot());
    });
    expect(result.current.disabled).toBe(true);
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    expect(result.current.disabled).toBe(false);
  });

  it("送った設定をすぐ表示し、届いたらサーバーの設定に任せる", () => {
    const { result, send, rerender } = setup();
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    act(() => {
      result.current.change(CUSTOM);
    });
    const sent = send.mock.calls[0]?.[0] as Extract<
      ClientMessage,
      { type: "room:idea-map-settings" }
    >;
    expect(sent).toMatchObject({
      type: "room:idea-map-settings",
      settings: CUSTOM,
    });
    expect(result.current.ideaMapSettings).toEqual(CUSTOM);
    act(() => {
      result.current.applyMessage({
        type: "room:idea-map-settings-changed",
        ideaMapSettings: CUSTOM,
        operationId: sent.operationId,
      });
    });
    rerender({ ideaMapSettings: CUSTOM, connected: true });
    expect(result.current.ideaMapSettings).toEqual(CUSTOM);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("断られたら元の設定に戻して知らせる", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    act(() => {
      result.current.change(CUSTOM);
    });
    const sent = send.mock.calls[0]?.[0] as Extract<
      ClientMessage,
      { type: "room:idea-map-settings" }
    >;
    let handled = false;
    act(() => {
      handled = result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "forbidden",
        operationId: sent.operationId,
      });
    });
    expect(handled).toBe(true);
    expect(result.current.ideaMapSettings).toEqual(DEFAULT_IDEA_MAP_SETTINGS);
    expect(notify.error).toHaveBeenCalledTimes(1);
  });

  it("5 秒を過ぎてから通ったと届いたら、出した失敗を取り下げる", () => {
    vi.useFakeTimers();
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    act(() => {
      result.current.change(CUSTOM);
    });
    const sent = send.mock.calls[0]?.[0] as Extract<
      ClientMessage,
      { type: "room:idea-map-settings" }
    >;
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(notify.error).toHaveBeenCalledOnce();
    act(() => {
      result.current.applyMessage({
        type: "room:idea-map-settings-changed",
        ideaMapSettings: CUSTOM,
        operationId: sent.operationId,
      });
    });
    expect(notify.recovered).toHaveBeenCalledExactlyOnceWith(
      notify.error.mock.calls[0]?.[0],
    );
  });

  it("返事が来なければ 5 秒で元に戻して知らせる", () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    act(() => {
      result.current.change(CUSTOM);
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.ideaMapSettings).toEqual(DEFAULT_IDEA_MAP_SETTINGS);
    expect(notify.error).toHaveBeenCalledTimes(1);
  });

  it("続けて変えても、前の変更の返事を待つ時間は延ばさない", () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    act(() => {
      result.current.change({
        ...DEFAULT_IDEA_MAP_SETTINGS,
        background: "plain",
      });
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => {
      result.current.change(CUSTOM);
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    // 1回目の返事は来ないまま5秒たったので知らせる。2回目はまだ待つ。
    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(result.current.ideaMapSettings).toEqual(CUSTOM);
  });

  it("切れたら待っている変更をまとめて戻し、知らせは1回にする", () => {
    const { result, rerender } = setup();
    act(() => {
      result.current.applyMessage(snapshot(DEFAULT_IDEA_MAP_SETTINGS));
    });
    act(() => {
      result.current.change({
        ...DEFAULT_IDEA_MAP_SETTINGS,
        background: "plain",
      });
      result.current.change(CUSTOM);
    });
    rerender({ ideaMapSettings: DEFAULT_IDEA_MAP_SETTINGS, connected: false });
    expect(result.current.ideaMapSettings).toEqual(DEFAULT_IDEA_MAP_SETTINGS);
    expect(notify.error).toHaveBeenCalledTimes(1);
  });
});
