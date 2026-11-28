import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingSiteNav } from "./landing-site-nav";

const meta = {
  title: "Landing/LandingSiteNav",
  component: LandingSiteNav,
  decorators: [
    (Story) => (
      <div className={`${styles.theme} bg-[var(--lp-surface)] p-6`}>
        <Story />
      </div>
    ),
  ],
  args: { locale: "ja" },
} satisfies Meta<typeof LandingSiteNav>;
export default meta;

export const Japanese: StoryObj<typeof meta> = {};
export const English: StoryObj<typeof meta> = { args: { locale: "en" } };
