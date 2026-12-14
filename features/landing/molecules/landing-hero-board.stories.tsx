import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingHeroBoard } from "./landing-hero-board";

const meta = {
  title: "Landing/LandingHeroBoard",
  component: LandingHeroBoard,
  decorators: [
    (Story) => (
      <div
        className={`${styles.theme} ${styles.hero} max-w-xl p-6 text-[var(--lp-ink)]`}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LandingHeroBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const English: Story = { args: { locale: "en" } };
