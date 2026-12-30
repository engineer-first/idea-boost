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

/** 聞いている間。動く波と赤いマイクで、マイクが開いていることを見せる。 */
export const Listening: Story = { args: { status: "listening" } };

/** 声を送るブラウザで初めて押し、マイクの許可を待つ間。 */
export const PreparingWithSendingNotice: Story = {
  args: { status: "preparing", sendsVoice: true, showSendingNotice: true },
};

/** 声を送るブラウザで初めて聞き始めたとき。送ることを 3 秒だけ伝える。 */
export const ListeningWithSendingNotice: Story = {
  args: { status: "listening", sendsVoice: true, showSendingNotice: true },
};

/** マイクを拒否された後。次に押すまで理由を出す。 */
export const Denied: Story = { args: { error: "denied" } };

/** 認識データを取得できなかった・文字にできなかった後。 */
export const Failed: Story = { args: { error: "failed" } };

/** 入力欄が使えない間（押す前だけ）。小さいアイコンのボタンなので破線にせず薄くする。 */
export const Disabled: Story = { args: { disabled: true } };

/** 止めた後、話した分が文字になるのを待つ間。もう一度押すと続けて話せる。 */
export const Finishing: Story = { args: { status: "finishing" } };

/** その日の上限に達した。 */
export const Limit: Story = { args: { error: "limit" } };
