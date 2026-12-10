import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildContinuationCards } from "@/contracts/canvas-continuation.fixture";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { StitchPromptState } from "@/contracts/stitch-prompt";
import { buildStitchPrompt, STITCH_URL } from "./stitch-prompt";
import { useStitchPrompt } from "./use-stitch-prompt";

const cards = buildContinuationCards();
const template = buildStitchPrompt(cards, "ja");
const OP = "55555555-5555-4555-8555-555555555555";

function snapshot(stitchPrompt?: StitchPromptState): ServerMessage {
  return { type: "snapshot", stitchPrompt } as unknown as ServerMessage;
}

function setup(imageCount = 0) {
  const send = vi.fn((_message: ClientMessage) => true);
  const hook = renderHook(
    (props: { imageCount: number }) =>
      useStitchPrompt({
        cards,
        locale: "ja",
        connected: true,
        send,
        imageCount: props.imageCount,
      }),
    { initialProps: { imageCount } },
  );
  return { send, hook };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(OP);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("依頼文の雛形の状態", () => {
  it("続きのルームでなければ（スナップショットに無ければ）出さない", () => {
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(snapshot());
    });
    expect(hook.result.current.available).toBe(false);
  });

  it("下書きが無ければ雛形を、あれば自分の下書きを出す", () => {
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: { status: "idle" } }),
      );
    });
    expect(hook.result.current.available).toBe(true);
    expect(hook.result.current.text).toBe(template);
    expect(hook.result.current.openBlanks).toEqual(["users", "scene", "look"]);
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: "自分の文", examples: null }),
      );
    });
    expect(hook.result.current.text).toBe("自分の文");
  });

  it("書き換えは少し待ってから下書きとして送り、雛形と同じ文に戻したら空で送って消す", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
      hook.result.current.setText(`${template}追記`);
    });
    expect(send).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(send).toHaveBeenCalledWith({
      type: "stitch-prompt:draft",
      body: `${template}追記`,
    });
    // 雛形と同じ文に戻したら、下書きを消す。
    act(() => {
      hook.result.current.setText(template);
      vi.advanceTimersByTime(1000);
    });
    expect(hook.result.current.text).toBe(template);
    expect(send).toHaveBeenLastCalledWith({
      type: "stitch-prompt:draft",
      body: "",
    });
  });

  it("送る前に入り直しのスナップショットが来ても、書きかけを消さない", () => {
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
      hook.result.current.setText("書きかけ");
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
    });
    expect(hook.result.current.text).toBe("書きかけ");
  });

  it("切れて送れなかった書き換えは、入り直しのスナップショットの後に送り直す", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
    });
    send.mockReturnValue(false);
    act(() => {
      hook.result.current.setText("切れる前の文");
      vi.advanceTimersByTime(1000);
    });
    // 入り直しのスナップショットを受けている間は、まだ送れない。
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
    });
    send.mockReturnValue(true);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(send).toHaveBeenLastCalledWith({
      type: "stitch-prompt:draft",
      body: "切れる前の文",
    });
    expect(hook.result.current.text).toBe("切れる前の文");
  });

  it("欄から離れたら、待たずに下書きを送る", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
      hook.result.current.setText("離れる前の文");
      hook.result.current.saveNow();
    });
    expect(send).toHaveBeenCalledWith({
      type: "stitch-prompt:draft",
      body: "離れる前の文",
    });
  });

  it("全部消したら雛形に戻す", () => {
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: "前の文", examples: null }),
      );
      hook.result.current.setText("  ");
    });
    expect(hook.result.current.text).toBe(template);
  });

  it("例を頼むと 1 回だけ送り、届いた例で埋める所を埋められる", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: { status: "idle" } }),
      );
    });
    act(() => {
      hook.result.current.requestExamples();
      hook.result.current.requestExamples();
    });
    expect(
      send.mock.calls.filter(
        ([message]) => message.type === "stitch-prompt:examples",
      ),
    ).toHaveLength(1);
    expect(hook.result.current.requesting).toBe(true);
    act(() => {
      hook.result.current.applyMessage({
        type: "stitch-prompt:examples-updated",
        examples: {
          status: "ready",
          users: "部員",
          scene: "前日",
          look: "明るい",
        },
        operationId: OP,
      });
    });
    expect(hook.result.current.requesting).toBe(false);
    act(() => {
      hook.result.current.fillBlank("users");
    });
    expect(hook.result.current.text).toContain("【使う人】部員");
    expect(hook.result.current.openBlanks).toEqual(["scene", "look"]);
  });

  it("コピーして Stitch を開き、戻ってきた盤面に貼る場所を出し、画面が増えたら閉じる", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const tab = { opener: window } as unknown as Window;
    const open = vi.spyOn(window, "open").mockReturnValue(tab);
    const { hook } = setup(2);
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: { status: "idle" } }),
      );
    });
    await act(async () => {
      hook.result.current.copyAndOpen();
    });
    expect(writeText).toHaveBeenCalledWith(template);
    expect(open).toHaveBeenCalledWith(STITCH_URL, "_blank");
    // 開いた Stitch からこのタブを触らせない。
    expect(tab.opener).toBeNull();
    expect(hook.result.current.openBlocked).toBe(false);
    expect(hook.result.current.pasteGuide).toBe(true);
    hook.rerender({ imageCount: 3 });
    expect(hook.result.current.pasteGuide).toBe(false);
    // 貼った画面が消えて枚数が戻っても、閉じた案内は出し直さない。
    hook.rerender({ imageCount: 2 });
    expect(hook.result.current.pasteGuide).toBe(false);
  });

  it("開いた後にほかの人が画面を消しても、自分が貼れば案内を閉じる", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(async () => {}) },
    });
    vi.spyOn(window, "open").mockReturnValue({} as Window);
    const { hook } = setup(3);
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: { status: "idle" } }),
      );
    });
    await act(async () => {
      hook.result.current.copyAndOpen();
    });
    hook.rerender({ imageCount: 2 });
    expect(hook.result.current.pasteGuide).toBe(true);
    hook.rerender({ imageCount: 3 });
    expect(hook.result.current.pasteGuide).toBe(false);
  });

  it("新しいタブを開けなかったら、欄から Stitch を開けるようにする", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(async () => {}) },
    });
    vi.spyOn(window, "open").mockReturnValue(null);
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: { status: "idle" } }),
      );
    });
    await act(async () => {
      hook.result.current.copyAndOpen();
    });
    expect(hook.result.current.openBlocked).toBe(true);
    expect(hook.result.current.pasteGuide).toBe(true);
  });

  it("コピーできなかったら知らせ、Stitch は開かない", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: { status: "idle" } }),
      );
    });
    await act(async () => {
      hook.result.current.copyAndOpen();
    });
    expect(hook.result.current.copyFailed).toBe(true);
    expect(hook.result.current.pasteGuide).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });

  it("AI を使えない環境ではコピーだけして、Stitch は開かない", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: null, examples: null }),
      );
    });
    await act(async () => {
      hook.result.current.copyAndOpen();
    });
    expect(writeText).toHaveBeenCalledWith(template);
    expect(open).not.toHaveBeenCalled();
    expect(hook.result.current.copied).toBe(true);
    expect(hook.result.current.pasteGuide).toBe(false);
  });

  it("自分の AI が整えた文は、送り直さずに欄へ入れる（AI がもう下書きに残している）", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ draft: "前の文", examples: { status: "idle" } }),
      );
    });
    act(() => {
      hook.result.current.adopt("AI が整えた文");
    });
    expect(hook.result.current.text).toBe("AI が整えた文");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(send).not.toHaveBeenCalled();
  });
});
