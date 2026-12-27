import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type FakeSpeechRecognitionControl,
  installFakeSpeechRecognition,
} from "../logic/fake-speech-recognition.fixture";
import { VoiceInputControl } from "./voice-input-control";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));
const microphone = vi.hoisted(() => ({ open: vi.fn(), usable: true }));
vi.mock("../logic/voice-microphone", () => ({
  openMicrophone: microphone.open,
  canUseMicrophone: () => microphone.usable,
}));

let fake: FakeSpeechRecognitionControl | undefined;
const endpoint = "/api/rooms/room-1/voice";
const mic = () => screen.queryByRole("button", { name: "声で書く" });

async function show(props: { endpoint?: string | null } = {}) {
  render(<VoiceInputControl onText={vi.fn()} disabled={false} {...props} />);
  await act(async () => {});
}
const press = (button: HTMLElement | null) =>
  act(async () => {
    if (button) fireEvent.click(button);
  });

beforeEach(() => {
  window.localStorage.clear();
  microphone.usable = true;
  microphone.open.mockReset().mockResolvedValue({ close: vi.fn() });
});
afterEach(() => {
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

it("認識データが端末にあれば、声を送らず端末の中だけで聞く", async () => {
  fake = installFakeSpeechRecognition({ availability: "available" });
  await show({ endpoint });
  await press(mic());
  expect(fake.last()?.processLocally).toBe(true);
  expect(microphone.open).not.toHaveBeenCalled();
  expect(screen.queryByText(/Cloudflare/)).not.toBeInTheDocument();
});

it("認識データがまだ無ければ、待たせずにサーバーで聞き、裏で次のために取る", async () => {
  fake = installFakeSpeechRecognition({ availability: "downloadable" });
  await show({ endpoint });
  await press(mic());
  await press(screen.getByRole("button", { name: "はじめる" }));
  expect(microphone.open).toHaveBeenCalledTimes(1);
  expect(fake.installCalls).toHaveLength(1);
  await press(mic());
  await act(async () => fake?.finishInstall(true));
  await press(mic());
  expect(fake.last()?.started).toBe(true);
  expect(microphone.open).toHaveBeenCalledTimes(1);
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
