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
const microphone = vi.hoisted(() => ({ open: vi.fn(), usable: true }));
vi.mock("../logic/voice-microphone", () => ({
  openMicrophone: microphone.open,
  canUseMicrophone: () => microphone.usable,
}));

let fake: FakeSpeechRecognitionControl | undefined;
const endpoint = "/api/rooms/room-1/voice";
const mic = () => screen.queryByRole("button", { name: "声で書く" });
const notice = () => screen.queryByText("声を AI に送ります");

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fake?.restore();
  fake = undefined;
});

it("声を送るブラウザでは、1 回押すだけで聞き始め、送ることを 3 秒だけ伝える", async () => {
  await show({ endpoint });
  vi.useFakeTimers();
  await press(mic());
  expect(microphone.open).toHaveBeenCalledTimes(1);
  expect(mic()).toHaveAttribute("aria-pressed", "true");
  expect(notice()).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(2_900));
  expect(notice()).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(200));
  expect(notice()).not.toBeInTheDocument();
  // 一度伝えたら、次からは出さない。
  await press(mic());
  await press(mic());
  expect(microphone.open).toHaveBeenCalledTimes(2);
  expect(notice()).not.toBeInTheDocument();
});

it("マイクの許可を待つ間も送ることを伝え、聞き始めてから 3 秒は残す", async () => {
  let allow = () => {};
  microphone.open.mockReturnValue(
    new Promise<void>((resolve) => {
      allow = resolve;
    }),
  );
  await show({ endpoint });
  vi.useFakeTimers();
  await press(mic());
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(notice()).toBeInTheDocument();
  await act(async () => allow());
  await act(() => vi.advanceTimersByTimeAsync(2_900));
  expect(notice()).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(200));
  expect(notice()).not.toBeInTheDocument();
});

it("マイクを断られたら送る知らせを消し、次に押したときにもう一度伝える", async () => {
  microphone.open.mockRejectedValueOnce(
    new DOMException("denied", "NotAllowedError"),
  );
  await show({ endpoint });
  await press(mic());
  expect(screen.getByText("マイクを使えません")).toBeInTheDocument();
  expect(notice()).not.toBeInTheDocument();
  await press(mic());
  expect(notice()).toBeInTheDocument();
});

it("認識データが端末にあれば、声を送らず端末の中だけで聞く", async () => {
  fake = installFakeSpeechRecognition({ availability: "available" });
  await show({ endpoint });
  await press(mic());
  expect(fake.last()?.processLocally).toBe(true);
  expect(microphone.open).not.toHaveBeenCalled();
  expect(notice()).not.toBeInTheDocument();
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
  await waitFor(() => expect(microphone.open).toHaveBeenCalledTimes(1));
  expect(notice()).toBeInTheDocument();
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
  expect(notice()).not.toBeInTheDocument();
  expect(microphone.open).not.toHaveBeenCalled();
});

it("声を送ることを伝えた後でも、認識データを持つ Chrome では送らない", async () => {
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

it("前に話した声が文字にならなくても、聞いている間は送る知らせを 3 秒残す", async () => {
  let hear = (_: Float32Array) => {};
  microphone.open.mockImplementation(async (handlers) => {
    hear = handlers.onSamples;
  });
  let refuse = (_: Response) => {};
  vi.stubGlobal("fetch", (_: string, init?: RequestInit) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => {
          refuse = resolve;
        })
      : Promise.resolve(Response.json({ ok: true })),
  );
  await show({ endpoint });
  vi.useFakeTimers();
  await press(mic());
  act(() =>
    hear(
      Float32Array.from({ length: 16_000 }, (_, i) => 0.2 * Math.sin(i / 8)),
    ),
  );
  await press(mic());
  await press(mic());
  await act(async () => refuse(new Response(null, { status: 403 })));
  await act(() => vi.advanceTimersByTimeAsync(2_900));
  expect(mic()).toHaveAttribute("aria-pressed", "true");
  expect(notice()).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(200));
  expect(notice()).not.toBeInTheDocument();
});

it("伝えたことを保存できないブラウザでも聞き始め、次もまた伝える", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  await show({ endpoint });
  vi.useFakeTimers();
  await press(mic());
  expect(microphone.open).toHaveBeenCalledTimes(1);
  await act(() => vi.advanceTimersByTimeAsync(3_100));
  await press(mic());
  await press(mic());
  expect(notice()).toBeInTheDocument();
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
