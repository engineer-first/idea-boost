import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { EN_GUIDES, GUIDES } from "../logic/guide-content";
import { GuideArticleView } from "./guide-article-view";

const meta = {
  title: "Landing/GuideArticleView",
  component: GuideArticleView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
  args: { guide: GUIDES[0], locale: "ja" },
} satisfies Meta<typeof GuideArticleView>;
export default meta;

export const HackathonIdea: StoryObj<typeof meta> = {};

export const English: StoryObj<typeof meta> = {
  args: { guide: EN_GUIDES[0], locale: "en" },
};
