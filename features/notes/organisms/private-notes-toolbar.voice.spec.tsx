import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { VOICE_SAMPLE_RATE } from "@/contracts/voice-input";
import {
  type FakeSpeechRecognitionControl,
  installFakeSpeechRecognition,
} from "../logic/fake-speech-recognition.fixture";
import { VoiceInputSettingProvider } from "../molecules/voice-input-setting";
import { PrivateNotesToolbar } from "./private-notes-toolbar";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));
const microphone = vi.hoisted(() => ({
  usable: false,
  samples: (_: Float32Array) => {},
}));
vi.mock("../logic/voice-microphone", () => ({
  canUseMicrophone: () => microphone.usable,
  openMicrophone: async (handlers: {
    onSamples: (samples: Float32Array) => void;
  }) => {
    microphone.samples = handlers.onSamples;
  },
}));
// 文言は共通の設定（日本語）のまま、画面の言語だけを差し替える。
const locale = vi.hoisted(() => ({ value: "ja" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const { default: app } = await import("@/messages/ja/app.json");
  return {
    ...actual,
    useLocale: () => locale.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: "ja",
        messages: { app },
        namespace: namespace as never,
      }),
  };
});

function renderToolbar(wrapper?: (children: ReactNode) => ReactNode) {
  const props = {
    notes: [buildNote({ id: "old", visibility: "private" as const })],
    disabled: false,
    selectedNoteId: null,
    canCreateNote: true,
    canEditNote: true,
    canDeleteNote: true,
    canMoveNote: true,
    onSelect: vi.fn(),
    onAdd: vi.fn(() => "create-1"),
    onContentChange: vi.fn(),
    onDelete: vi.fn(),
    onDragStart: vi.fn(),
  };
  const toolbar = <PrivateNotesToolbar {...props} />;
  render(<>{wrapper ? wrapper(toolbar) : toolbar}</>);
  return props;
}

const withVoice = (children: ReactNode) => (
  <VoiceInputSettingProvider enabled>{children}</VoiceInputSettingProvider>
);

describe("PrivateNotesToolbar の音声入力", () => {
  let fake: FakeSpeechRecognitionControl;

  beforeEach(() => {
    captureAnalyticsEvent.mockClear();
    fake = installFakeSpeechRecognition({ availability: "available" });
  });

  afterEach(() => {
    fake.restore();
    locale.value = "ja";
    microphone.usable = false;
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("設定が無い画面ではマイクのボタンを出さない", async () => {
    renderToolbar();
    await act(async () => {});
    expect(
      screen.queryByRole("button", { name: /声で書く/ }),
    ).not.toBeInTheDocument();
  });

  it("話した文は入力欄に入るだけで付箋にならず、直してから Enter で付箋にする", async () => {
    const props = renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(composer, { target: { value: "地図で" } });

    await act(async () => {
      fireEvent.click(mic);
    });
    const recognition = fake.last();
    act(() => recognition?.emitStart());
    expect(mic).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("聞いています")).toBeInTheDocument();

    act(() => recognition?.emitResult("空いている席を探す", true));
    expect(composer).toHaveValue("地図で空いている席を探す");
    expect(props.onAdd).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(mic);
    });
    act(() => recognition?.emitEnd());
    expect(mic).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("聞いています")).not.toBeInTheDocument();

    fireEvent.change(composer, { target: { value: "空いている席を探す" } });
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(props.onAdd).toHaveBeenCalledWith("空いている席を探す");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      "voice_input_note_added",
      {},
    );
  });

  it("聞き取りの途中の文は欄の続きに薄く見せるだけで、付箋には入れない", async () => {
    const props = renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(composer, { target: { value: "地図で" } });
    await act(async () => {
      fireEvent.click(mic);
    });
    const recognition = fake.last();
    act(() => {
      recognition?.emitStart();
      recognition?.emitResult("空いて いる", false);
    });
    expect(screen.getByText("空いている")).toBeInTheDocument();
    expect(composer).toHaveValue("地図で");
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(props.onAdd).toHaveBeenCalledWith("地図で");
    act(() => recognition?.emitResult("空いている席", true));
    expect(screen.queryByText("空いている")).not.toBeInTheDocument();
    expect(composer).toHaveValue("空いている席");
  });

  it("言いよどみだけの声の後でも、手で書いた文に句点を足さない", async () => {
    renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(composer, { target: { value: "新しい" } });
    await act(async () => {
      fireEvent.click(mic);
    });
    act(() => {
      fake.last()?.emitStart();
      fake.last()?.emitResult("えーと。", true);
    });
    act(() => fake.last()?.emitResult("カフェ", true));
    expect(composer).toHaveValue("新しいカフェ");
  });

  it("声を使わずに書いた付箋は、音声から書いた付箋として数えない", async () => {
    const props = renderToolbar(withVoice);
    await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(composer, { target: { value: "手で書いた案" } });
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(props.onAdd).toHaveBeenCalledWith("手で書いた案");
    expect(captureAnalyticsEvent).not.toHaveBeenCalledWith(
      "voice_input_note_added",
      {},
    );
  });
  it("声で書いた文を全部選んで打ち直した付箋は、音声から書いた付箋として数えない", async () => {
    const props = renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    await act(async () => {
      fireEvent.click(mic);
    });
    const recognition = fake.last();
    act(() => {
      recognition?.emitStart();
      recognition?.emitResult("空いている席を探す", true);
      recognition?.emitEnd();
    });
    fireEvent.change(composer, { target: { value: "手で打ち直した案" } });
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(props.onAdd).toHaveBeenCalledWith("手で打ち直した案");
    expect(captureAnalyticsEvent).not.toHaveBeenCalledWith(
      "voice_input_note_added",
      {},
    );
  });
  it("英語の画面では、続けて確定した文と前の文を空白でつなぐ", async () => {
    locale.value = "en";
    renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(composer, { target: { value: "Map" } });
    await act(async () => {
      fireEvent.click(mic);
    });
    const recognition = fake.last();
    expect(recognition?.lang).toBe("en-US");
    act(() => {
      recognition?.emitStart();
      recognition?.emitResult("find a seat", true);
      recognition?.emitResult("near the window", true);
    });
    expect(composer).toHaveValue("Map find a seat near the window");
  });

  it("日本語を変換している間に確定した文は、変換が終わってから入力欄に足す", async () => {
    renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    await act(async () => {
      fireEvent.click(mic);
    });
    const recognition = fake.last();
    act(() => recognition?.emitStart());
    fireEvent.compositionStart(composer);
    fireEvent.change(composer, { target: { value: "ちず" } });
    act(() => recognition?.emitResult("空いている席", true));
    expect(composer).toHaveValue("ちず");
    fireEvent.change(composer, { target: { value: "地図" } });
    fireEvent.compositionEnd(composer);
    expect(composer).toHaveValue("地図空いている席");
  });
  it("変換中のまま入力欄から離れたら、待たせていた声の文をすぐ入力欄に足す", async () => {
    renderToolbar(withVoice);
    const mic = await screen.findByRole("button", { name: /声で書く/ });
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    await act(async () => {
      fireEvent.click(mic);
    });
    const recognition = fake.last();
    act(() => recognition?.emitStart());
    fireEvent.compositionStart(composer);
    act(() => recognition?.emitResult("空いている席", true));
    fireEvent.blur(composer);
    expect(composer).toHaveValue("空いている席");
    act(() => recognition?.emitResult("窓の近く", true));
    expect(composer).toHaveValue("空いている席窓の近く");
  });

  it.each([
    ["認識データがまだ無い Chrome", "downloadable"],
    ["端末の中の認識が使えないブラウザ", "unavailable"],
  ] as const)(
    "%sで、確認の後に声を送って書いた文も、声から書いた付箋として数える",
    async (_, availability) => {
      fake.restore();
      fake = installFakeSpeechRecognition({ availability });
      microphone.usable = true;
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ ok: true, text: "空いている席。" })),
      );
      const props = renderToolbar((children) => (
        <VoiceInputSettingProvider enabled endpoint="/api/rooms/room-1/voice">
          {children}
        </VoiceInputSettingProvider>
      ));
      const mic = await screen.findByRole("button", { name: /声で書く/ });
      const composer = screen.getByRole("textbox", { name: "付箋を書く" });
      fireEvent.click(mic);
      const start = await screen.findByRole("button", { name: "はじめる" });
      await act(async () => {
        fireEvent.click(start);
      });
      act(() =>
        microphone.samples(
          Float32Array.from(
            { length: VOICE_SAMPLE_RATE },
            (_, i) =>
              0.2 * Math.sin((2 * Math.PI * 200 * i) / VOICE_SAMPLE_RATE),
          ),
        ),
      );
      await act(async () => {
        fireEvent.click(mic);
      });
      await waitFor(() => expect(composer).toHaveValue("空いている席"));
      fireEvent.keyDown(composer, { key: "Enter" });
      expect(props.onAdd).toHaveBeenCalledWith("空いている席");
      expect(captureAnalyticsEvent).toHaveBeenCalledWith(
        "voice_input_note_added",
        {},
      );
      expect(JSON.stringify(captureAnalyticsEvent.mock.calls)).not.toContain(
        "席",
      );
    },
  );
});
