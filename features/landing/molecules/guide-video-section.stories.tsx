import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getGuideVideos, getIndexVideos } from "../logic/team-videos";
import { GuideVideoRows } from "./guide-video-section";
import styles from "./landing.module.css";

const meta = {
  title: "Landing/GuideVideoRows",
  component: GuideVideoRows,
  decorators: [
    (Story) => (
      <div
        className={`${styles.theme} mx-auto max-w-3xl bg-[var(--lp-surface)] px-6 py-6`}
      >
        <Story />
      </div>
    ),
  ],
  args: { videos: getGuideVideos("how-might-we"), locale: "ja" },
} satisfies Meta<typeof GuideVideoRows>;
export default meta;

/** 解説ページ：解説動画 1 本と Shorts。 */
export const GuidePageVideos: StoryObj<typeof meta> = {};

/** 解説の一覧：解説動画をすべてと、新しい Shorts。 */
export const IndexVideos: StoryObj<typeof meta> = {
  args: {
    videos: [...getIndexVideos().videos, ...getIndexVideos().shorts],
  },
};

/** Shorts だけの解説。 */
export const ShortsOnly: StoryObj<typeof meta> = {
  args: { videos: getGuideVideos("online-icebreaker") },
};
