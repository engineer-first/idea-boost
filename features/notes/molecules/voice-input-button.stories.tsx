import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { VoiceInputButton } from "./voice-input-button";

const meta = {
  title: "Notes/VoiceInputButton",
  component: VoiceInputButton,
  args: { status: "idle", error: null, onToggle: fn() },
} satisfies Meta<typeof VoiceInputButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 押す前。マイクだけを出す。 */
export const Idle: Story = {};

/** 初回に日本語の認識データを取得している間・マイクの許可を待つ間。 */
export const Preparing: Story = { args: { status: "preparing" } };

/** 聞いている間。赤い点と「聞いています」で、マイクが開いていることを見せる。 */
export const Listening: Story = { args: { status: "listening" } };

/** マイクを拒否された後。次に押すまで理由を出す。 */
export const Denied: Story = { args: { error: "denied" } };

/** 認識データを取得できなかった・文字にできなかった後。 */
export const Failed: Story = { args: { error: "failed" } };
