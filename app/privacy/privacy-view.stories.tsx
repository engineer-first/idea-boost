import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PrivacyView } from "./privacy-view";

const meta = {
  title: "Privacy/PrivacyView",
  component: PrivacyView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PrivacyView>;
export default meta;
export const Default: StoryObj<typeof meta> = { args: {} };
// 運営が成果を読まない専用環境（OPERATOR_OUTCOME_ACCESS=disabled）。
export const OperatorAccessDisabled: StoryObj<typeof meta> = {
  args: { operatorOutcomeAccess: false },
};
// AI を出さない専用環境（AI_FEATURES=disabled）。
export const AiDisabled: StoryObj<typeof meta> = {
  args: { aiFeatures: false },
};
