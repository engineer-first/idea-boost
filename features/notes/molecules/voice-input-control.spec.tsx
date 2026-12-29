import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type FakeSpeechRecognitionControl,
  installFakeSpeechRecognition,
} from "../logic/fake-speech-recognition.fixture";
import { VoiceInputControl } from "./voice-input-control";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));
const noticeActions = () =>
  captureAnalyticsEvent.mock.calls
    .filter(([event]) => event === "voice_input_notice")
    .map(([, properties]) => properties.action);
const microphone = vi.hoisted(() => ({ open: vi.fn(), usable: true }));
vi.mock("../logic/voice-microphone", () => ({
  openMicrophone: microphone.open,
  canUseMicrophone: () => microphone.usable,
}));

let fake: FakeSpeechRecognitionControl | undefined;
const endpoint = "/api/rooms/room-1/voice";
const mic = () => screen.queryByRole("button", { name: "声で書く" });

async function show(
  props: { endpoint?: string | null; onPressed?: () => void } = {},
) {
  render(<VoiceInputControl onText={vi.fn()} disabled={false} {...props} />);
  await act(async () => {});
}
const press = (button: HTMLElement | null) =>
  act(async () => {
    if (button) fireEvent.click(button);
  });

beforeEach(() => {
  window.localStorage.clear();
  captureAnalyticsEvent.mockClear();
  microphone.usable = true;
  microphone.open.mockReset().mockResolvedValue(undefined);
  // 聞き始める前の確認。今日はまだ送れる。
  vi.stubGlobal("fetch", async () => Response.json({ ok: true }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fake?.restore();
  fake = undefined;
});

it("端末の中で文字にできないブラウザでは、声を送ることを伝えてからマイクを開く", async () => {
  await show({ endpoint });
  await press(mic());
  expect(microphone.open).not.toHaveBeenCalled();
  expect(screen.getByText(/Cloudflare の AI に送って/)).toBeInTheDocument();
  await press(screen.getByRole("button", { name: "はじめる" }));
  expect(microphone.open).toHaveBeenCalledTimes(1);
  expect(screen.getByText("聞いています")).toBeInTheDocument();
  // 一度伝えたら、次からはすぐ聞く。
  await press(mic());
  await press(mic());
  expect(microphone.open).toHaveBeenCalledTimes(2);
});

it("声を送る前の確認は名前つきで開き、Esc で閉じるとマイクのボタンへフォーカスが戻る", async () => {
  await show({ endpoint });
  await press(mic());
  const dialog = screen.getByRole("dialog", { name: "声で書く" });
  await act(async () => {
    fireEvent.keyDown(dialog, { key: "Escape" });
  });
  await waitFor(() => expect(mic()).toHaveFocus());
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(microphone.open).not.toHaveBeenCalled();
});

it("Esc で閉じた後に開き直して「はじめる」を押すと、マイクではなく入力欄へフォーカスが移る", async () => {
  const input = document.body.appendChild(document.createElement("textarea"));
  await show({ endpoint, onPressed: () => input.focus() });
  await press(mic());
  await act(async () => {
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  });
  await waitFor(() => expect(mic()).toHaveFocus());
  await press(mic());
  await press(screen.getByRole("button", { name: "はじめる" }));
  // 吹き出しが消えた後の処理（次のタスク）でも、入力欄から奪われないことを見る。
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(input).toHaveFocus();
  input.remove();
});

it("Esc で閉じてすぐ別の欄へ移ったら、吹き出しが消えた後もフォーカスを奪わない", async () => {
  const input = document.body.appendChild(document.createElement("textarea"));
  await show({ endpoint });
  await press(mic());
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  input.focus();
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(input).toHaveFocus();
  input.remove();
});

it("認識データが端末にあれば、声を送らず端末の中だけで聞く", async () => {
  fake = installFakeSpeechRecognition({ availability: "available" });
  await show({ endpoint });
  await press(mic());
  expect(fake.last()?.processLocally).toBe(true);
  expect(microphone.open).not.toHaveBeenCalled();
  expect(screen.queryByText(/Cloudflare/)).not.toBeInTheDocument();
});

it("端末の中の認識が失敗しても、声を送る方へは切り替えない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({ availability: "available" });
  await show({ endpoint });
  await press(mic());
  act(() => {
    fake?.last()?.emitError("network");
    fake?.last()?.emitEnd();
  });
  await press(mic());
  expect(fake.instances).toHaveLength(2);
  expect(microphone.open).not.toHaveBeenCalled();
});

it("端末の中で聞けるか分かるまでは、マイクを出さない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({ availability: "available" });
  render(
    <VoiceInputControl onText={vi.fn()} disabled={false} endpoint={endpoint} />,
  );
  expect(mic()).toBeNull();
  await act(async () => {});
  expect(mic()).toBeInTheDocument();
});

it("認識データがまだ無ければ、待たせずにサーバーで聞き、裏で次のために取る", async () => {
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  await show({ endpoint });
  await press(mic());
  await press(await screen.findByRole("button", { name: "はじめる" }));
  expect(microphone.open).toHaveBeenCalledTimes(1);
  expect(fake.installCalls).toHaveLength(1);
  await press(mic());
  await act(async () => fake?.finishInstall(true));
  await press(mic());
  expect(fake.last()?.started).toBe(true);
  expect(microphone.open).toHaveBeenCalledTimes(1);
});

it("認識データを持つ Chrome では、このサイトで初めて押したときも声を送らない", async () => {
  fake = installFakeSpeechRecognition({
    availability: "downloadable",
    alreadyInstalled: true,
  });
  await show({ endpoint });
  // 押すまでは、データの取得につながる問い合わせをしない。
  expect(fake.installCalls).toHaveLength(0);
  await press(mic());
  expect(fake.last()?.started).toBe(true);
  expect(fake.last()?.processLocally).toBe(true);
  expect(screen.queryByText(/Cloudflare/)).not.toBeInTheDocument();
  expect(microphone.open).not.toHaveBeenCalled();
});

it("声を送ることを承諾済みでも、認識データを持つ Chrome では送らない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({
    availability: "downloadable",
    alreadyInstalled: true,
  });
  await show({ endpoint });
  await press(mic());
  expect(fake.last()?.started).toBe(true);
  expect(microphone.open).not.toHaveBeenCalled();
});

it("認識データがあるかを確かめる間に続けて押しても、二重に始めない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  await show({ endpoint });
  await press(mic());
  await press(mic());
  expect(microphone.open).not.toHaveBeenCalled();
  await waitFor(() => expect(microphone.open).toHaveBeenCalledTimes(1));
  expect(fake.installCalls).toHaveLength(1);
  expect(await screen.findByText("聞いています")).toBeInTheDocument();
});

it("認識データの取得が続いている間は、次に押したときに待たせない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  await show({ endpoint });
  await press(mic());
  await waitFor(() => expect(microphone.open).toHaveBeenCalledTimes(1));
  await press(mic());
  await press(mic());
  expect(microphone.open).toHaveBeenCalledTimes(2);
  expect(fake.installCalls).toHaveLength(1);
});

it("知らせを読む間に認識データがそろったら、「はじめる」を押しても声を送らない", async () => {
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  await show({ endpoint });
  await press(mic());
  const start = await screen.findByRole("button", { name: "はじめる" });
  await act(async () => fake?.finishInstall(true));
  await press(start);
  expect(fake.last()?.started).toBe(true);
  expect(microphone.open).not.toHaveBeenCalled();
});

it("端末の中の認識が無いブラウザ（Safari など）では、押した操作の中ですぐマイクを開く", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  await show({ endpoint });
  const button = mic();
  act(() => {
    if (button) fireEvent.click(button);
    expect(microphone.open).toHaveBeenCalledTimes(1);
  });
  await act(async () => {});
});

it("認識データがあるかを確かめる間に入力欄が使えなくなったら、聞き始めない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  const props = { onText: vi.fn(), endpoint };
  const { rerender } = render(
    <VoiceInputControl {...props} disabled={false} />,
  );
  await act(async () => {});
  await press(mic());
  rerender(<VoiceInputControl {...props} disabled />);
  await act(async () => fake?.finishInstall(true));
  expect(fake.instances).toHaveLength(0);
  expect(microphone.open).not.toHaveBeenCalled();
});

it("承諾を保存できないブラウザでも、「はじめる」を押せば聞き始める", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  await show({ endpoint });
  await press(mic());
  await press(screen.getByRole("button", { name: "はじめる" }));
  expect(microphone.open).toHaveBeenCalledTimes(1);
});

it("認識データがあるかを確かめる間に画面から外れたら、マイクを開かない", async () => {
  window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  const { unmount } = render(
    <VoiceInputControl onText={vi.fn()} disabled={false} endpoint={endpoint} />,
  );
  await act(async () => {});
  await press(mic());
  unmount();
  await act(async () => fake?.finishInstall(true));
  expect(fake.instances).toHaveLength(0);
  expect(microphone.open).not.toHaveBeenCalled();
});

it("声を送らない環境では、端末の中で聞けるときだけマイクを出す", async () => {
  await show();
  expect(mic()).toBeNull();
});

it("マイクを扱えないブラウザでは出さない", async () => {
  microphone.usable = false;
  await show({ endpoint });
  expect(mic()).toBeNull();
});

it("声を送る前の確認が、出た・閉じた・はじめたを 1 回ずつ数え、承諾した後は数えない", async () => {
  await show({ endpoint });
  await press(mic());
  expect(noticeActions()).toEqual(["open"]);
  await act(async () => {
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  });
  expect(noticeActions()).toEqual(["open", "close"]);
  await waitFor(() => expect(mic()).toHaveFocus());
  await press(mic());
  await press(screen.getByRole("button", { name: "はじめる" }));
  expect(noticeActions()).toEqual(["open", "close", "open", "start"]);
  await press(mic());
  await press(mic());
  expect(noticeActions()).toHaveLength(4);
});

it("端末の中で聞けて確認を出さないときは、確認の数を増やさない", async () => {
  fake = installFakeSpeechRecognition({ availability: "available" });
  await show({ endpoint });
  await press(mic());
  expect(noticeActions()).toEqual([]);
});

it("確認が出ている間にマイクを押し直して閉じても、出た・閉じたを 1 回ずつ数える", async () => {
  await show({ endpoint });
  await press(mic());
  // 外を押したことを見張り始めるのは、出た次のタスクから。
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  const button = mic() as HTMLElement;
  await act(async () => {
    fireEvent.pointerDown(button, { button: 0, pointerType: "mouse" });
    fireEvent.click(button);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(noticeActions()).toEqual(["open", "close"]);
});

it.each([
  ["認識データがそろった後", { ok: true }],
  ["今日の上限に達した後", { ok: false, reason: "limit" }],
])(
  "送れなかった声があれば、%sに押しても、その声を先に送り直す",
  async (_, ready) => {
    window.localStorage.setItem("voice-input-sending-accepted:r1", "1");
    const sent: unknown[] = [];
    let online = false;
    let check: unknown = { ok: true };
    vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(check);
      sent.push(init.body);
      if (!online) throw new TypeError("offline");
      return Response.json({ ok: true, text: "前の文" });
    });
    let hear = (_: Float32Array) => {};
    microphone.open.mockImplementation(async (handlers) => {
      hear = handlers.onSamples;
    });
    fake = installFakeSpeechRecognition({ availability: "downloadable" });
    const onText = vi.fn();
    render(
      <VoiceInputControl
        onText={onText}
        disabled={false}
        endpoint={endpoint}
      />,
    );
    await act(async () => {});
    await press(mic());
    await waitFor(() =>
      expect(screen.getByText("聞いています")).toBeInTheDocument(),
    );
    act(() =>
      hear(
        Float32Array.from({ length: 16_000 }, (_, i) => 0.2 * Math.sin(i / 8)),
      ),
    );
    vi.useFakeTimers();
    await press(mic());
    await act(() => vi.advanceTimersByTimeAsync(2_500));
    // 押し直しても、まだ送れない。
    check = ready;
    await press(mic());
    await act(() => vi.advanceTimersByTimeAsync(2_500));
    vi.useRealTimers();
    expect(screen.getByText("声を文字にできませんでした")).toBeInTheDocument();
    await act(async () => fake?.finishInstall(true));
    online = true;
    await press(mic());
    expect(sent).toHaveLength(7);
    expect(onText).toHaveBeenCalledWith("前の文");
    expect(fake.instances).toHaveLength(0);
    vi.unstubAllGlobals();
  },
);
