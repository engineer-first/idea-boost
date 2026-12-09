import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { connectedAiConnectionsFixture } from "@/contracts/ai-connections.fixture";
import { AiConnectButton } from "./ai-connect-button";
import { AiConnectProvider } from "./ai-connect-provider";

const meta = {
  title: "AiConnect/AiConnectButton",
  component: AiConnectButton,
  args: { from: "home" },
  decorators: [
    (Story) => (
      <AiConnectProvider
        fetchConnections={async () => connectedAiConnectionsFixture()}
      >
        <Story />
      </AiConnectProvider>
    ),
  ],
} satisfies Meta<typeof AiConnectButton>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 共通ヘッダーの右上（ホーム・成果の一覧など）。 */
export const Header: Story = {};
/** 盤面の右上の操作欄。高さ 40px で、狭い幅では「AI」だけにする。 */
export const Hud: Story = { args: { from: "board", variant: "hud" } };
/** 成果画面の本文の中。 */
export const Inline: Story = { args: { from: "outcome", variant: "inline" } };
