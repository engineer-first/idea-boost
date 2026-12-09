import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AiConnectProvider } from "@/features/ai-connect";
import { PrdConnectorGuide } from "./prd-connector-guide";

const meta = {
  title: "Room/PrdConnectorGuide",
  component: PrdConnectorGuide,
  args: { roomId: "9c7a1e2b-1111-4111-8111-111111111111" },
  decorators: [
    (Story) => (
      <AiConnectProvider
        fetchConnections={async () => ({
          url: "https://ideaboost.dev/api/mcp",
          signInRequired: false,
          connections: [],
        })}
      >
        <Story />
      </AiConnectProvider>
    ),
  ],
} satisfies Meta<typeof PrdConnectorGuide>;
export default meta;
type Story = StoryObj<typeof meta>;

/** この成果から Claude で始める一手と、どの画面とも同じ「自分の AI をつなぐ」を並べる。 */
export const Default: Story = {};
/** ゲスト向け。この成果から始めるリンクは出さず、つなぐダイアログ（ログインしてつなぐ）へ案内する。 */
export const SignInRequired: Story = { args: { signInRequired: true } };
