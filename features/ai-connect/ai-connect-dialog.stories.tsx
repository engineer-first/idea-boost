import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent, within } from "storybook/test";
import {
  connectedAiConnectionsFixture,
  emptyAiConnectionsFixture,
} from "@/contracts/ai-connections.fixture";
import { AiConnectDialog } from "./ai-connect-dialog";

const meta = {
  title: "AiConnect/AiConnectDialog",
  component: AiConnectDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    onRetry: fn(),
    onDisconnect: fn(),
    onToolAction: fn(),
    onCopied: fn(),
    state: { status: "ready", data: emptyAiConnectionsFixture() },
  },
} satisfies Meta<typeof AiConnectDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** はじめての人。使っている AI のカードを選ぶ。 */
export const NotConnected: Story = {};
/** つないだ AI があれば、名前と最後に使った日と「外す」を出す。 */
export const Connected: Story = {
  args: { state: { status: "ready", data: connectedAiConnectionsFixture() } },
};
/** 外している途中。文言は残し、スピナーを添えて押せなくする。 */
export const Disconnecting: Story = {
  args: {
    state: { status: "ready", data: connectedAiConnectionsFixture() },
    disconnecting: true,
  },
};
/** 外せなかった。つながっている表示のまま、外せなかったことを出す。 */
export const DisconnectFailed: Story = {
  args: {
    state: { status: "ready", data: connectedAiConnectionsFixture() },
    disconnectFailed: true,
  },
};
/** 続きのキャンバスから開いた。Claude Code・Codex で待ち受けを始める 1 行を出す（ADR 0057）。 */
export const WithListen: Story = {
  args: {
    state: { status: "ready", data: connectedAiConnectionsFixture() },
    listenRoomId: "44444444-4444-4444-8444-444444444444",
  },
};
/** 開いている間に、ほかのアプリでつないで戻ってきた。 */
export const JustConnected: Story = {
  args: {
    state: { status: "ready", data: connectedAiConnectionsFixture() },
    justConnected: "Claude",
  },
};
/** カードを選ぶと、その道具の次の一手を出す。 */
export const ToolPicked: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(body.getByTestId("ai-connect-tool-claude-code")).getByRole(
        "button",
      ),
    );
  },
};
/** 手動で入れる。左で AI を選ぶと、右に手順とコピーできるコマンド・JSON を出す。 */
export const Manual: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(body.getByText("手動で入れる"));
    await userEvent.click(body.getByRole("tab", { name: "Cursor" }));
  },
};
export const Loading: Story = { args: { state: { status: "loading" } } };
// 開き直した直後。前に読んだ一覧で道具の欄は出したまま、つながりは読み終わるまで言い切らない。
export const Checking: Story = {
  args: {
    state: {
      status: "ready",
      data: emptyAiConnectionsFixture(),
      checking: true,
    },
  },
};
export const LoadError: Story = { args: { state: { status: "error" } } };
/** ゲスト。Google でログインしてからつなぐ。 */
export const SignInRequired: Story = {
  args: {
    state: {
      status: "ready",
      data: emptyAiConnectionsFixture({ signInRequired: true }),
    },
    onSignIn: fn(async () => {}),
  },
};
/** つなぐ設定の無い環境。 */
export const Unavailable: Story = {
  args: {
    state: { status: "ready", data: emptyAiConnectionsFixture({ url: null }) },
  },
};
