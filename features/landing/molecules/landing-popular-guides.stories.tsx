import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingPopularGuides } from "./landing-popular-guides";

const meta = {
  title: "Landing/LandingPopularGuides",
  component: LandingPopularGuides,
  decorators: [
    (Story) => (
      <div className={`${styles.theme} bg-[var(--lp-surface)] p-6`}>
        <Story />
      </div>
    ),
  ],
  args: { locale: "ja" },
} satisfies Meta<typeof LandingPopularGuides>;
export default meta;

export const Japanese: StoryObj<typeof meta> = {};
export const English: StoryObj<typeof meta> = { args: { locale: "en" } };
