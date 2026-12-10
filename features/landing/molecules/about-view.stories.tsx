import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getLandingEntry } from "../logic/landing-entry";
import { SITE_OPERATOR } from "../logic/site-operator";
import { AboutView } from "./about-view";

const meta = {
  title: "Landing/AboutView",
  component: AboutView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
  args: {
    locale: "ja",
    operator: SITE_OPERATOR,
    entry: getLandingEntry(false, undefined, "ja"),
  },
} satisfies Meta<typeof AboutView>;
export default meta;

export const Default: StoryObj<typeof meta> = {};

/** 英語版：既定の運営者は英語の名義、窓口も英語の名前で出す。 */
export const English: StoryObj<typeof meta> = {
  args: { locale: "en", entry: getLandingEntry(false, undefined, "en") },
};

/** 招待から来た人：開始ボタンは招待の参加確認へ進む。 */
export const FromInvite: StoryObj<typeof meta> = {
  args: { entry: getLandingEntry(false, "/invite/ABC234", "ja") },
};

/** 専用環境：運営者名と窓口を導入企業のものに差し替える。 */
export const DedicatedEnvironment: StoryObj<typeof meta> = {
  args: {
    operator: {
      name: "株式会社アクメ 情報システム部",
      contactUrl: "https://intra.acme.example/help",
      contactLabel: "お問い合わせ窓口",
    },
  },
};
