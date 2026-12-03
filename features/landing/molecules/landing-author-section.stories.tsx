import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingAuthorSection } from "./landing-author-section";

const meta = {
  title: "Landing/LandingAuthorSection",
  component: LandingAuthorSection,
  decorators: [
    (Story) => (
      <div className={`${styles.theme} bg-[var(--lp-surface)] px-6`}>
        <Story />
      </div>
    ),
  ],
  args: { locale: "ja" },
} satisfies Meta<typeof LandingAuthorSection>;
export default meta;

export const Japanese: StoryObj<typeof meta> = {};
export const English: StoryObj<typeof meta> = { args: { locale: "en" } };
