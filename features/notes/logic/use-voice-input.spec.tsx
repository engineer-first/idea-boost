import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type FakeSpeechRecognition,
  installFakeSpeechRecognition,
} from "./fake-speech-recognition.fixture";
import {
  useVoiceInput,
  VOICE_INPUT_MAX_MS,
  VOICE_INPUT_SILENCE_MS,
} from "./use-voice-input";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

describe("useVoiceInput", () => {
  let restore: (() => void) | undefined;

  beforeEach(() => {
    captureAnalyticsEvent.mockClear();
  });

  afterEach(() => {
    restore?.();
    restore = undefined;
    vi.useRealTimers();
  });

  it("ブラウザに音声認識が無ければ、使えない状態のままにする", async () => {
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("unsupported"));
  });

  it("端末内で日本語を認識できないブラウザ（unavailable）では使えない状態にする", async () => {
    restore = installFakeSpeechRecognition({
      availability: "unavailable",
    }).restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("unsupported"));
  });

  it("設定で切った環境では、ブラウザに問い合わせず使えない状態にする", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: false, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("unsupported"));
    expect(fake.availableCalls).toEqual([]);
  });

  it("押すと端末内だけで日本語を聞き、確定した文を渡す。もう一度押すと止める", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const onText = vi.fn();
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(fake.availableCalls).toEqual([
      { langs: ["ja-JP"], processLocally: true },
    ]);

    await act(() => result.current.toggle());
    // マイクのボタンを押した回数を数える（聞き始めの許可を待つ前に送る）。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_pressed", {
      action: "start",
    });
    const recognition = fake.last() as FakeSpeechRecognition;
    expect(recognition.lang).toBe("ja-JP");
    expect(recognition.processLocally).toBe(true);
    expect(recognition.started).toBe(true);
    act(() => recognition.emitStart());
    expect(result.current.status).toBe("listening");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_started", {
      engine: "device",
    });

    act(() => recognition.emitResult("忘れ物を知らせるアプリ", false));
    expect(onText).not.toHaveBeenCalled();
    act(() => recognition.emitResult("忘れ物を知らせるアプリ", true));
    expect(onText).toHaveBeenCalledWith("忘れ物を知らせるアプリ");

    await act(() => result.current.toggle());
    expect(recognition.stopped).toBe(true);
    // 止めた分は別のイベントにし、押した回数には足さない。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_stopped", {
      action: "stop",
    });
    expect(
      captureAnalyticsEvent.mock.calls.filter(
        ([event]) => event === "voice_input_pressed",
      ),
    ).toHaveLength(1);
    act(() => recognition.emitEnd());
    expect(result.current.status).toBe("idle");
  });

  it("マイクの許可を待つ間にもう一度押したら、止めたではなく取り消したと数える", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    await act(() => result.current.toggle());
    expect(captureAnalyticsEvent.mock.calls).toEqual([
      ["voice_input_pressed", { action: "start" }],
      ["voice_input_stopped", { action: "cancel" }],
    ]);
  });

  it("止めた後、文字になるのを待つ間に続けて押しても、止めた回数は 1 回と数える", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    act(() => (fake.last() as FakeSpeechRecognition).emitStart());
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("finishing");
    await act(() => result.current.toggle());
    expect(
      captureAnalyticsEvent.mock.calls.filter(
        ([event]) => event === "voice_input_stopped",
      ),
    ).toEqual([["voice_input_stopped", { action: "stop" }]]);
  });

  it("止めたときに確定していない文は、捨てずに渡す", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const onText = vi.fn();
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => {
      recognition.emitStart();
      recognition.emitResult("課題の締め切りを忘れる", false);
    });
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("finishing");
    act(() => recognition.emitEnd());
    expect(onText.mock.calls).toEqual([["課題の締め切りを忘れる"]]);
    expect(result.current.status).toBe("idle");
  });

  it("止めても終わりの知らせが来なければ、待たせずに終える", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const onText = vi.fn();
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    vi.useFakeTimers();
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => {
      recognition.emitStart();
      recognition.emitResult("空いている席", false);
    });
    await act(() => result.current.toggle());
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.status).toBe("idle");
    expect(recognition.aborted).toBe(true);
    expect(onText.mock.calls).toEqual([["空いている席"]]);
  });

  it("日本語の認識データが端末に無ければ、押したときだけ取得してから聞き始める", async () => {
    const fake = installFakeSpeechRecognition({ availability: "downloadable" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(fake.installCalls).toEqual([]);

    let pressed: Promise<void> | undefined;
    act(() => {
      pressed = result.current.toggle();
    });
    expect(result.current.status).toBe("preparing");
    expect(fake.installCalls).toEqual([
      { langs: ["ja-JP"], processLocally: true },
    ]);
    expect(fake.last()).toBeUndefined();

    await act(async () => {
      fake.finishInstall(true);
      await pressed;
    });
    expect(fake.last()?.started).toBe(true);
  });

  it("認識データを取得できなければ、聞き始めずに失敗を知らせる", async () => {
    const fake = installFakeSpeechRecognition({ availability: "downloadable" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    let pressed: Promise<void> | undefined;
    act(() => {
      pressed = result.current.toggle();
    });
    await act(async () => {
      fake.finishInstall(false);
      await pressed;
    });
    expect(fake.last()).toBeUndefined();
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("failed");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_failed", {
      reason: "install",
    });
  });

  it("マイクを拒否されたら止めて、拒否されたことを知らせる", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => {
      recognition.emitError("not-allowed");
      recognition.emitEnd();
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("denied");
    // 理由は種類だけを送る。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_failed", {
      reason: "denied",
      code: "not-allowed",
    });
  });

  it("話さずに終わった（no-speech）・自分で止めた（aborted）は失敗として数えない", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => {
      recognition.emitError("no-speech");
      recognition.emitError("aborted");
      recognition.emitEnd();
    });
    expect(captureAnalyticsEvent).not.toHaveBeenCalledWith(
      "voice_input_failed",
      expect.anything(),
    );
  });

  it("認識の途中で失敗したら、失敗の種類を数える", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => {
      recognition.emitError("language-not-supported");
      recognition.emitEnd();
    });
    expect(result.current.error).toBe("failed");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_failed", {
      reason: "recognition",
      code: "language-not-supported",
    });
  });

  it("聞き始めてから上限の時間が過ぎたら、押さなくても止める", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    vi.useFakeTimers();
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => recognition.emitStart());
    // 話し続けている間は、声がしないときの停止は働かない。
    for (let at = 5_000; at < VOICE_INPUT_MAX_MS; at += 5_000)
      act(() => {
        vi.advanceTimersByTime(5_000);
        recognition.emitResult("話し", false);
      });
    act(() => vi.advanceTimersByTime(4_999));
    expect(recognition.stopped).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(recognition.stopped).toBe(true);
  });

  it("声がしないまま時間が過ぎたら、押さなくても止める", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    vi.useFakeTimers();
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    // マイクの許可を待つ間は数えない。
    act(() => vi.advanceTimersByTime(VOICE_INPUT_SILENCE_MS));
    expect(recognition.stopped).toBe(false);
    act(() => recognition.emitStart());
    act(() => vi.advanceTimersByTime(VOICE_INPUT_SILENCE_MS - 1));
    act(() => recognition.emitResult("空いている席", false));
    act(() => vi.advanceTimersByTime(VOICE_INPUT_SILENCE_MS - 1));
    expect(recognition.stopped).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(recognition.stopped).toBe(true);
  });

  it("途中の文が出ている間に画面から外れたら、薄い文を残さない", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const onInterim = vi.fn();
    const { result, unmount } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn(), onInterim }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    act(() => {
      fake.last()?.emitStart();
      fake.last()?.emitResult("空いている", false);
    });
    expect(onInterim).toHaveBeenLastCalledWith("空いている");
    unmount();
    expect(onInterim).toHaveBeenLastCalledWith("");
  });

  it("画面から外れたら聞くのをやめる", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result, unmount } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    unmount();
    expect(recognition.aborted).toBe(true);
  });
  it("認識データの取得中に画面から外れたら、取得が終わってもマイクを開かない", async () => {
    const fake = installFakeSpeechRecognition({ availability: "downloadable" });
    restore = fake.restore;
    const { result, unmount } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    let pressed: Promise<void> | undefined;
    act(() => {
      pressed = result.current.toggle();
    });
    unmount();
    fake.finishInstall(true);
    await pressed;
    expect(fake.last()).toBeUndefined();
  });

  it("聞き始められなかったら（start が例外）、準備中のままにせず失敗を知らせる", async () => {
    const fake = installFakeSpeechRecognition({
      availability: "available",
      startThrows: true,
    });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toBe("failed");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("voice_input_failed", {
      reason: "start",
    });
  });

  it("渡した言語で聞く（英語の画面では en-US）", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, lang: "en-US", onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(fake.availableCalls).toEqual([
      { langs: ["en-US"], processLocally: true },
    ]);
    await act(() => result.current.toggle());
    expect(fake.last()?.lang).toBe("en-US");
  });
  it("認識データの取得中にもう一度押すと取り消し、取得が終わってもマイクを開かない", async () => {
    const fake = installFakeSpeechRecognition({ availability: "downloadable" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    let pressed: Promise<void> | undefined;
    act(() => {
      pressed = result.current.toggle();
    });
    expect(result.current.status).toBe("preparing");
    await act(() => result.current.toggle());
    expect(result.current.status).toBe("idle");
    await act(async () => {
      fake.finishInstall(true);
      await pressed;
    });
    expect(fake.last()).toBeUndefined();
    expect(result.current.status).toBe("idle");
  });

  it("聞き始めの知らせ（start イベント）が来なくても、押してから上限の時間で止める", async () => {
    const fake = installFakeSpeechRecognition({ availability: "available" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    vi.useFakeTimers();
    await act(() => result.current.toggle());
    const recognition = fake.last() as FakeSpeechRecognition;
    act(() => vi.advanceTimersByTime(VOICE_INPUT_MAX_MS));
    expect(recognition.stopped).toBe(true);
  });
  it("認識データの取得中に言語が変わったら取り消し、前の言語で聞き始めない", async () => {
    const fake = installFakeSpeechRecognition({ availability: "downloadable" });
    restore = fake.restore;
    const { result, rerender } = renderHook(
      ({ lang }) => useVoiceInput({ enabled: true, lang, onText: vi.fn() }),
      { initialProps: { lang: "ja-JP" } },
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    let pressed: Promise<void> | undefined;
    act(() => {
      pressed = result.current.toggle();
    });
    rerender({ lang: "en-US" });
    await act(async () => {
      fake.finishInstall(true);
      await pressed;
    });
    expect(fake.last()).toBeUndefined();
    await waitFor(() => expect(result.current.status).toBe("idle"));
  });

  it("取り消した後も取得が済んでいれば、次に押したときは取得し直さずに聞き始める", async () => {
    const fake = installFakeSpeechRecognition({ availability: "downloadable" });
    restore = fake.restore;
    const { result } = renderHook(() =>
      useVoiceInput({ enabled: true, onText: vi.fn() }),
    );
    await waitFor(() => expect(result.current.status).toBe("idle"));
    let pressed: Promise<void> | undefined;
    act(() => {
      pressed = result.current.toggle();
    });
    await act(() => result.current.toggle());
    await act(async () => {
      fake.finishInstall(true);
      await pressed;
    });
    await act(() => result.current.toggle());
    expect(fake.installCalls).toHaveLength(1);
    expect(fake.last()?.started).toBe(true);
  });

  describe("聞き取りの結果を数える", () => {
    const finished = () =>
      captureAnalyticsEvent.mock.calls.filter(
        ([event]) => event === "voice_input_finished",
      );
    async function listen() {
      const fake = installFakeSpeechRecognition({ availability: "available" });
      restore = fake.restore;
      const hook = renderHook(() =>
        useVoiceInput({ enabled: true, onText: vi.fn() }),
      );
      await waitFor(() => expect(hook.result.current.status).toBe("idle"));
      await act(() => hook.result.current.toggle());
      return { ...hook, recognition: fake.last() as FakeSpeechRecognition };
    }

    it.each([
      ["確定した文が入った", "空いている席", true, "text"],
      ["止めたときに途中の文が入った", "空いている席", false, "text"],
      ["言いよどみだけで何も入らなかった", "えーと、", true, "empty"],
    ])("%s", async (_, transcript, isFinal, expected) => {
      const { recognition } = await listen();
      act(() => {
        recognition.emitStart();
        recognition.emitResult(transcript, isFinal);
      });
      expect(finished()).toEqual([]);
      act(() => recognition.emitEnd());
      expect(finished()).toEqual([
        ["voice_input_finished", { engine: "device", result: expected }],
      ]);
    });

    it("何も話さずに終わったら、空として 1 回だけ数える", async () => {
      const { recognition, unmount } = await listen();
      act(() => {
        recognition.emitStart();
        recognition.emitEnd();
        recognition.emitEnd();
      });
      unmount();
      expect(finished()).toEqual([
        ["voice_input_finished", { engine: "device", result: "empty" }],
      ]);
    });

    it("聞いている間に画面から外れても、そこまでの結果を数える", async () => {
      const { recognition, unmount } = await listen();
      act(() => {
        recognition.emitStart();
        recognition.emitResult("空いている席", true);
      });
      unmount();
      expect(finished()).toEqual([
        ["voice_input_finished", { engine: "device", result: "text" }],
      ]);
    });

    it("マイクを断られて聞き始めなかったら数えない", async () => {
      const { recognition } = await listen();
      act(() => {
        recognition.emitError("not-allowed");
        recognition.emitEnd();
      });
      expect(finished()).toEqual([]);
    });
  });
});
