import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VOICE_SAMPLE_RATE } from "@/contracts/voice-input";
import {
  useServerVoiceInput,
  VOICE_UNSENT_KEEP_MS,
} from "./use-server-voice-input";
import { VOICE_INPUT_SILENCE_MS } from "./use-voice-input";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const microphone = vi.hoisted(() => ({
  open: vi.fn(),
  close: vi.fn(),
  samples: (_: Float32Array) => {},
  lost: () => {},
}));
vi.mock("./voice-microphone", () => ({ openMicrophone: microphone.open }));

const audio = (seconds: number, volume: number) =>
  Float32Array.from(
    { length: seconds * VOICE_SAMPLE_RATE },
    (_, i) => volume * Math.sin((2 * Math.PI * 200 * i) / VOICE_SAMPLE_RATE),
  );
const speak = () => {
  microphone.samples(audio(1, 0.2));
  microphone.samples(audio(1, 0));
};

type Reply = { ok: boolean; text?: string; reason?: string };
const replies: ((reply: Reply | Error, status?: number) => void)[] = [];
const request = vi.fn(
  () =>
    new Promise<Response>((resolve, reject) => {
      replies.push((reply, status = 200) =>
        reply instanceof Error
          ? reject(reply)
          : resolve(Response.json(reply, { status })),
      );
    }),
);

/** 聞き始める前の「今日はまだ送れるか」への返事。 */
const check = vi.fn();

function setup() {
  const props = {
    endpoint: "/api/rooms/room-1/voice",
    lang: "ja-JP",
    onText: vi.fn(),
    onInterim: vi.fn(),
    onLevel: vi.fn(),
    onLimit: vi.fn(),
  };
  return { props, ...renderHook(() => useServerVoiceInput(props)) };
}

describe("useServerVoiceInput", () => {
  beforeEach(() => {
    replies.length = 0;
    request.mockClear();
    check
      .mockReset()
      .mockImplementation(async () => Response.json({ ok: true }));
    captureAnalyticsEvent.mockClear();
    microphone.close.mockClear();
    microphone.open.mockReset().mockImplementation(async (handlers) => {
      microphone.samples = handlers.onSamples;
      microphone.lost = handlers.onLost;
      handlers.signal.addEventListener("abort", microphone.close);
    });
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? (request as (...args: unknown[]) => Promise<Response>)(url, init)
        : check(url),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("話の切れ目ごとに送り、返事が前後しても話した順に入れる", async () => {
    const { result, props } = setup();
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("listening");
    act(() => {
      speak();
      speak();
    });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0]).toEqual([
      expect.stringMatching(
        /^\/api\/rooms\/room-1\/voice\?lang=ja&clip=[0-9a-f-]{36}$/,
      ),
      expect.objectContaining({ method: "POST" }),
    ]);
    expect(props.onInterim).toHaveBeenLastCalledWith("…");
    await act(async () => replies[1]?.({ ok: true, text: "二つ目" }));
    expect(props.onText).not.toHaveBeenCalled();
    await act(async () => replies[0]?.({ ok: true, text: "一つ目" }));
    expect(props.onText.mock.calls).toEqual([["一つ目"], ["二つ目"]]);
    expect(props.onInterim).toHaveBeenLastCalledWith("");
    expect(result.current.status).toBe("listening");
  });

  it("止めたらすぐマイクを閉じ、話の途中までを文字にする", async () => {
    const { result, props } = setup();
    await act(() => result.current.toggle());
    act(() => microphone.samples(audio(1, 0.2)));
    expect(request).not.toHaveBeenCalled();
    await act(() => result.current.toggle());
    expect(microphone.close).toHaveBeenCalled();
    expect(result.current.status).toBe("finishing");
    await act(async () => replies[0]?.({ ok: true, text: "途中まで" }));
    expect(props.onText).toHaveBeenCalledWith("途中まで");
    expect(result.current.status).toBe("idle");
  });

  it("声がしないまま時間が過ぎたら、何も送らずに止める", async () => {
    const { result } = setup();
    await act(() => result.current.toggle());
    act(() => microphone.samples(audio(VOICE_INPUT_SILENCE_MS / 1000 + 1, 0)));
    expect(result.current.status).toBe("idle");
    expect(microphone.close).toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it("回線が切れても待ってやり直し、話した内容を失わない", async () => {
    const { result, props } = setup();
    await act(() => result.current.toggle());
    vi.useFakeTimers();
    act(speak);
    await act(async () => replies[0]?.(new TypeError("Failed to fetch")));
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => replies[1]?.({ ok: true, text: "空いている席" }));
    expect(props.onText).toHaveBeenCalledWith("空いている席");
    expect(result.current.error).toBeNull();
  });

  it("もう一度押して止めた分は、押した回数に足さず、止めたと数える", async () => {
    const { result } = setup();
    await act(() => result.current.toggle());
    await act(() => result.current.toggle());
    const pressesAndStops = captureAnalyticsEvent.mock.calls.filter(
      ([event]) =>
        event === "voice_input_pressed" || event === "voice_input_stopped",
    );
    expect(pressesAndStops).toEqual([
      ["voice_input_pressed", { action: "start" }],
      ["voice_input_stopped", { action: "stop" }],
    ]);
  });

  it("今日の上限に達したら、マイクを止めて知らせる", async () => {
    const { result, props } = setup();
    await act(() => result.current.toggle());
    act(speak);
    await act(async () => replies[0]?.({ ok: false, reason: "limit" }));
    expect(request).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("limit");
    expect(props.onLimit).toHaveBeenCalled();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_failed", {
      reason: "limit",
    });
  });

  it("今日の上限に達していたら、話し始める前に止めて知らせる", async () => {
    check.mockImplementation(async () =>
      Response.json({ ok: false, reason: "limit" }),
    );
    const { result, props } = setup();
    await act(() => result.current.toggle());
    expect(check).toHaveBeenCalledWith("/api/rooms/room-1/voice");
    expect(captureAnalyticsEvent).not.toHaveBeenCalledWith(
      "voice_input_started",
      expect.anything(),
    );
    expect(microphone.close).toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("limit");
    expect(props.onLimit).toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ["失敗した", async () => Promise.reject(new TypeError("Failed to fetch"))],
    ["返ってこない", () => new Promise<Response>(() => {})],
  ])("上限の確認が%sときは、待たせ続けずに聞き始める", async (_, reply) => {
    check.mockImplementation(reply);
    vi.useFakeTimers();
    const { result } = setup();
    act(() => void result.current.toggle());
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current.status).toBe("listening");
  });

  describe("送り直しがすべて失敗したとき", () => {
    const clipOf = (call: number) =>
      new URL(
        String((request.mock.calls as unknown[][])[call]?.[0]),
        "https://app.test",
      ).searchParams.get("clip");
    const bodyOf = (call: number) =>
      (
        (request.mock.calls as unknown[][])[call]?.[1] as
          | RequestInit
          | undefined
      )?.body;

    async function failAll() {
      const hook = setup();
      await act(() => hook.result.current.toggle());
      vi.useFakeTimers();
      act(speak);
      for (const [index, delay] of [500, 2_000, 0].entries()) {
        await act(async () => replies[index]?.(new TypeError("offline")));
        await act(() => vi.advanceTimersByTimeAsync(delay));
      }
      expect(request).toHaveBeenCalledTimes(3);
      expect(hook.result.current.error).toBe("failed");
      expect(hook.result.current.hasUnsent).toBe(true);
      return hook;
    }

    it("もう一度押すと、同じ声を送り直して、新しく話した文より先に入れる", async () => {
      const { result, props } = await failAll();
      await act(() => result.current.toggle());
      expect(request).toHaveBeenCalledTimes(4);
      expect(bodyOf(3)).toBe(bodyOf(0));
      act(speak);
      await act(async () => replies[4]?.({ ok: true, text: "新しい文" }));
      await act(async () => replies[3]?.({ ok: true, text: "前の文" }));
      expect(props.onText.mock.calls).toEqual([["前の文"], ["新しい文"]]);
      expect(result.current.hasUnsent).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it("前の声の失敗の直後に、聞き始める前の確認が上限と返っても、声を捨てず次に押したときに送り直す", async () => {
      const { result, props } = setup();
      await act(() => result.current.toggle());
      act(() => microphone.samples(audio(1, 0.2)));
      await act(() => result.current.toggle());
      vi.useFakeTimers();
      const busy = { ok: false, reason: "busy" };
      await act(async () => replies[0]?.(busy));
      await act(() => vi.advanceTimersByTimeAsync(500));
      await act(async () => replies[1]?.(busy));
      await act(() => vi.advanceTimersByTimeAsync(2_000));
      let answer = (_: Response) => {};
      check.mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve;
          }),
      );
      act(() => void result.current.toggle());
      await act(async () => replies[2]?.(busy));
      expect(result.current.hasUnsent).toBe(true);
      await act(async () =>
        answer(Response.json({ ok: false, reason: "limit" })),
      );
      expect(result.current.error).toBe("limit");
      expect(result.current.hasUnsent).toBe(true);
      act(() => void result.current.toggle());
      await act(async () => replies[3]?.({ ok: true, text: "前の文" }));
      expect(props.onText).toHaveBeenCalledWith("前の文");
      expect(result.current.hasUnsent).toBe(false);
    });

    it("どの送り直しにも同じ番号を付け、別の声には別の番号を付ける", async () => {
      const { result } = await failAll();
      await act(() => result.current.toggle());
      act(speak);
      expect(new Set([0, 1, 2, 3].map(clipOf)).size).toBe(1);
      expect(clipOf(4)).not.toBe(clipOf(0));
    });

    it("押さないまま時間が過ぎたら、声を捨てる", async () => {
      const { result } = await failAll();
      await act(() => vi.advanceTimersByTimeAsync(VOICE_UNSENT_KEEP_MS));
      expect(result.current.hasUnsent).toBe(false);
      await act(() => result.current.toggle());
      expect(request).toHaveBeenCalledTimes(3);
    });
  });

  it("返事が来ないままなら、待つのをやめて送り直す", async () => {
    const timeouts: AbortController[] = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      timeouts.push(controller);
      return controller.signal;
    });
    request.mockImplementationOnce(
      (...args: unknown[]) =>
        new Promise((_, reject) => {
          const { signal } = args[1] as RequestInit;
          signal?.addEventListener("abort", () => reject(signal.reason));
        }),
    );
    const { result, props } = setup();
    await act(() => result.current.toggle());
    vi.useFakeTimers();
    act(speak);
    await act(async () => timeouts[0]?.abort());
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => replies[0]?.({ ok: true, text: "空いている席" }));
    expect(props.onText).toHaveBeenCalledWith("空いている席");
  });

  it("長い話は、遅い回線でも送り終えられるだけ待つ", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { result } = setup();
    await act(() => result.current.toggle());
    act(() => microphone.samples(audio(3, 0.2)));
    await act(() => result.current.toggle());
    // 3 秒の声は 96,000 バイト。上り 256kbps で送ると 3 秒かかる。
    expect(timeout.mock.calls[0]?.[0]).toBeGreaterThanOrEqual(18_000);
  });

  it("送れない声があったら止めるが、話している途中の分は送る", async () => {
    const { result, props } = setup();
    await act(() => result.current.toggle());
    act(() => {
      speak();
      microphone.samples(audio(1, 0.2));
    });
    await act(async () => replies[0]?.({ ok: false }, 404));
    expect(microphone.close).toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => replies[1]?.({ ok: true, text: "続き" }));
    expect(props.onText).toHaveBeenCalledWith("続き");
    expect(result.current.error).toBe("failed");
  });

  it("前に止めた録音の失敗で、今の録音は止めない", async () => {
    const { result } = setup();
    await act(() => result.current.toggle());
    act(() => microphone.samples(audio(1, 0.2)));
    await act(() => result.current.toggle());
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("listening");
    await act(async () => replies[0]?.({ ok: false }, 404));
    expect(result.current.status).toBe("listening");
  });

  it("ルームから外れていたら（404）、やり直さずに失敗を知らせる", async () => {
    const { result } = setup();
    await act(() => result.current.toggle());
    act(speak);
    await act(async () => replies[0]?.({ ok: false }, 404));
    expect(request).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe("failed");
    // もう一度送っても変わらないので、声を持ち続けない。
    expect(result.current.hasUnsent).toBe(false);
  });

  it("マイクを断られたら、断られたことを知らせる", async () => {
    microphone.open.mockRejectedValue(new DOMException("", "NotAllowedError"));
    const { result } = setup();
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("denied");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_failed", {
      reason: "denied",
      code: "notallowederror",
    });
  });

  it("マイクが開くのを待つ間に取り消したら、開き終わるのを待たずに閉じる", async () => {
    let allow = (_: unknown) => {};
    microphone.open.mockImplementation((handlers) => {
      handlers.signal.addEventListener("abort", microphone.close);
      return new Promise((resolve) => {
        allow = resolve;
      });
    });
    const { result } = setup();
    act(() => void result.current.toggle());
    await waitFor(() => expect(result.current.status).toBe("preparing"));
    await act(() => result.current.toggle());
    expect(microphone.close).toHaveBeenCalled();
    await act(async () => allow(undefined));
    expect(result.current.status).toBe("idle");
  });

  it("話の途中でマイクが外れたら、そこまでを文字にする", async () => {
    const { result } = setup();
    await act(() => result.current.toggle());
    act(() => microphone.samples(audio(1, 0.2)));
    act(() => microphone.lost());
    expect(request).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("finishing");
  });

  it("画面から外れたら、マイクを閉じて送らない", async () => {
    const { result, unmount } = setup();
    await act(() => result.current.toggle());
    act(() => microphone.samples(audio(1, 0.2)));
    unmount();
    expect(microphone.close).toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  describe("聞き取りの結果を数える", () => {
    const finished = () =>
      captureAnalyticsEvent.mock.calls.filter(
        ([event]) => event === "voice_input_finished",
      );
    const result = (value: string) => [
      ["voice_input_finished", { engine: "server", result: value }],
    ];

    it("止めた後、送った声の返事がすべて済んでから 1 回だけ数える", async () => {
      const hook = setup();
      await act(() => hook.result.current.toggle());
      act(() => {
        speak();
        microphone.samples(audio(1, 0.2));
      });
      await act(async () => replies[0]?.({ ok: true, text: "一つ目" }));
      await act(() => hook.result.current.toggle());
      expect(finished()).toEqual([]);
      await act(async () => replies[1]?.({ ok: true, text: "" }));
      expect(finished()).toEqual(result("text"));
      hook.unmount();
      await act(async () => {});
      expect(finished()).toHaveLength(1);
    });

    it.each([
      ["返事が空", { ok: true, text: "" }],
      ["返事が言いよどみだけ", { ok: true, text: "えーと、" }],
      ["今日の上限に達した", { ok: false, reason: "limit" }],
    ])("%sなら、空として数える", async (_, reply) => {
      const hook = setup();
      await act(() => hook.result.current.toggle());
      act(() => microphone.samples(audio(1, 0.2)));
      await act(() => hook.result.current.toggle());
      await act(async () => replies[0]?.(reply));
      expect(finished()).toEqual(result("empty"));
    });

    it("声がしないまま止まったら、空として数える", async () => {
      const hook = setup();
      await act(() => hook.result.current.toggle());
      await act(async () =>
        microphone.samples(audio(VOICE_INPUT_SILENCE_MS / 1000 + 1, 0)),
      );
      expect(finished()).toEqual(result("empty"));
    });

    it("前の録音の返事を待つ間に押し直しても、録音ごとに分けて数える", async () => {
      const hook = setup();
      await act(() => hook.result.current.toggle());
      act(() => microphone.samples(audio(1, 0.2)));
      await act(() => hook.result.current.toggle());
      await act(() => hook.result.current.toggle());
      await act(() => hook.result.current.toggle());
      expect(finished()).toEqual([]);
      await act(async () => replies[0]?.({ ok: true, text: "一つ目" }));
      expect(finished()).toEqual([...result("text"), ...result("empty")]);
    });

    it("聞いている間に画面から外れても、そこまでの結果を数える", async () => {
      const hook = setup();
      await act(() => hook.result.current.toggle());
      hook.unmount();
      await act(async () => {});
      expect(finished()).toEqual(result("empty"));
    });

    it("マイクを断られて聞き始めなかったら数えない", async () => {
      microphone.open.mockRejectedValue(
        new DOMException("", "NotAllowedError"),
      );
      const hook = setup();
      await act(() => hook.result.current.toggle());
      expect(finished()).toEqual([]);
    });
  });
});
