import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { emptyAiConnectionsFixture } from "@/contracts/ai-connections.fixture";
import { AiConnectProvider } from "@/features/ai-connect";
import { AppHeader } from "./app-header";

const meta = {
  title: "App/AppHeader",
  component: AppHeader,
  parameters: { nextjs: { navigation: { pathname: "/home" } } },
  args: { userName: "はな" },
  // 「自分の AI をつなぐ」は提供元の中でだけ出る（ログインした人の画面）。
  decorators: [
    (Story) => (
      <AiConnectProvider
        fetchConnections={async () => emptyAiConnectionsFixture()}
      >
        <Story />
      </AiConnectProvider>
    ),
  ],
} satisfies Meta<typeof AppHeader>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SavedName: Story = {};
export const Unset: Story = { args: { userName: "" } };
export const LongName: Story = { args: { userName: "あ".repeat(40) } };
/** 表示名の上限（15文字）。スマホ縦でもメニューの印まで画面に収まる。 */
export const MaxLengthName: Story = {
  args: { userName: "ながいなまえのじぶんのなまえだ" },
  // 実際の画面と同じく、ヘッダーを画面の幅いっぱいに置く。
  parameters: { layout: "fullscreen" },
};
export const Lobby: Story = {
  parameters: {
    nextjs: {
      navigation: {
        pathname: "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/start",
      },
    },
  },
};

export const Guest: Story = { args: { sessionKind: "guest" } };

export const Account: Story = { args: { sessionKind: "account" } };
export const AboutGuest: Story = {
  args: { sessionKind: "guest" },
  parameters: { nextjs: { navigation: { pathname: "/about" } } },
};
export const InviteAccount: Story = {
  args: { sessionKind: "account" },
  parameters: { nextjs: { navigation: { pathname: "/invite/ABC123" } } },
};
/** スマホ幅では入口を「AI をつなぐ」に縮め、ユーザーメニューと 1 行に並べる。 */
export const PhoneWithAiConnect: Story = {
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
