import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TEAM_VIDEOS } from "../logic/team-videos";
import { GuideVideoCard } from "./guide-video-card";
import styles from "./landing.module.css";

const short = TEAM_VIDEOS.find((video) => video.format === "short");
const long = TEAM_VIDEOS.find((video) => video.format === "video");
if (!short || !long) throw new Error("Shorts と解説動画の両方が要る");

const meta = {
  title: "Landing/GuideVideoCard",
  component: GuideVideoCard,
  decorators: [
    (Story) => (
      <ul className={`${styles.theme} bg-[var(--lp-surface)] p-6`}>
        <Story />
      </ul>
    ),
  ],
  args: { video: short, locale: "ja", className: "w-40" },
} satisfies Meta<typeof GuideVideoCard>;
export default meta;

export const Short: StoryObj<typeof meta> = {};
export const Explainer: StoryObj<typeof meta> = {
  args: { video: long, className: "w-80" },
};
