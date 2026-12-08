import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildNote } from "@/contracts/room-protocol.fixture";
import {
  type FakeSpeechRecognitionControl,
  installFakeSpeechRecognition,
} from "../logic/fake-speech-recognition.fixture";
import { VoiceInputSettingProvider } from "../molecules/voice-input-setting";
import { PrivateNotesToolbar } from "./private-notes-toolbar";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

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
});
