import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { installFakeSpeechRecognition } from "../logic/fake-speech-recognition.fixture";
import { VoiceInputControl } from "./voice-input-control";

const meta = {
  title: "Notes/VoiceInputControl",
  component: VoiceInputControl,
  args: { onText: fn(), onPressed: fn(), disabled: false },
} satisfies Meta<typeof VoiceInputControl>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 端末内で認識できるブラウザ。押すと波が動き、聞いていることを見せる。 */
export const Available: Story = {
  beforeEach: () =>
    installFakeSpeechRecognition({ availability: "available", autoStart: true })
      .restore,
};

/** 端末内で認識できないブラウザ（Safari・Firefox・スマホ）。何も出さない。 */
export const Unavailable: Story = {
  beforeEach: () =>
    installFakeSpeechRecognition({ availability: "unavailable" }).restore,
};
