import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SecurityView } from "./security-view";

const meta = {
  title: "Security/SecurityView",
  component: SecurityView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SecurityView>;
export default meta;
export const Default: StoryObj<typeof meta> = {};

// 企業ごとの専用環境。運営者名と窓口を差し替え、本文と違う設定を冒頭に示す。
export const DedicatedEnvironment: StoryObj<typeof meta> = {
  args: {
    operator: {
      name: "株式会社アクメ 情報システム部",
      contactUrl: "https://intra.acme.co.jp/help",
      contactLabel: "お問い合わせ窓口",
    },
    environment: {
      operatorOutcomeAccess: false,
      aiFeatures: false,
      allowedEmailDomains: ["acme.co.jp"],
      inviteCodeMaxAgeHours: 24,
      outcomeRetentionDays: 30,
      ipRestricted: true,
    },
  },
};
