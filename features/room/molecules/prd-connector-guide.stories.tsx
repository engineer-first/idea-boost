import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, within } from "storybook/test";
import { PrdConnectorGuide } from "./prd-connector-guide";

const meta = {
  title: "Room/PrdConnectorGuide",
  component: PrdConnectorGuide,
  args: {
    url: "https://ideaboost.dev/api/mcp",
    roomId: "9c7a1e2b-1111-4111-8111-111111111111",
  },
} satisfies Meta<typeof PrdConnectorGuide>;
export default meta;
type Story = StoryObj<typeof meta>;

/** つないだ後の人向け。この成果から Claude で始めるボタンだけを見せ、つなぎ方は畳む。 */
export const Default: Story = {};
/** はじめての人向け。つなぎ方を開き、つなぐ URL をコピーできる。 */
export const SetupOpen: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByText("はじめてのとき：Claude につなぐ"),
    );
  },
};
/** ゲスト向け。Google でログインしてからつなぐ。ログイン後はこの段へ戻り、書きかけも残る。 */
export const SignInRequired: Story = {
  args: { signInRequired: true, onSignIn: async () => {} },
};
