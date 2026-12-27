import { afterEach, expect, it, vi } from "vitest";
import { openMicrophone } from "./voice-microphone";

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const track = { stop: vi.fn(), onended: null };
  const context = {
    state: "running",
    sampleRate: 48_000,
    resume: () => Promise.resolve(),
    close: vi.fn(async () => {}),
    audioWorklet: { addModule: vi.fn(() => new Promise(() => {})) },
  };
  let allow = () => {};
  let deny = () => {};
  const getUserMedia = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        deny = () => reject(new DOMException("", "NotAllowedError"));
        allow = () => resolve({ getTracks: () => [track] });
      }),
  );
  vi.stubGlobal(
    "AudioContext",
    vi.fn(function open() {
      return context;
    }),
  );
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const closing = new AbortController();
  const opened = openMicrophone({
    onSamples: vi.fn(),
    onLost: vi.fn(),
    signal: closing.signal,
  });
  const settled = vi.fn();
  opened.then(settled, settled);
  return {
    track,
    context,
    closing,
    opened,
    allow: () => allow(),
    deny: () => deny(),
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

it("音を受け取る用意を待つ間に閉じたら、すぐマイクを止める", async () => {
  const { track, context, closing, allow } = setup();
  allow();
  await settle();
  expect(context.audioWorklet.addModule).toHaveBeenCalled();
  expect(track.stop).not.toHaveBeenCalled();
  closing.abort();
  expect(track.stop).toHaveBeenCalled();
  expect(context.close).toHaveBeenCalled();
});

it("許可を待つ間に閉じたら、許可された直後にマイクを止める", async () => {
  const { track, context, closing, opened, allow } = setup();
  closing.abort();
  allow();
  await expect(opened).rejects.toThrow();
  expect(track.stop).toHaveBeenCalled();
  expect(context.audioWorklet.addModule).not.toHaveBeenCalled();
});

it("マイクを断られた後に閉じても、2 回は閉じない", async () => {
  const { context, closing, opened, deny } = setup();
  deny();
  await expect(opened).rejects.toThrow();
  // Firefox は閉じた直後も state が変わらず、2 回目の close() が失敗する。
  closing.abort();
  expect(context.close).toHaveBeenCalledTimes(1);
});
