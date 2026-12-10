import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getLandingEntry } from "../logic/landing-entry";
import styles from "./landing.module.css";
import { LandingHeroSection } from "./landing-hero-section";

const meta = {
  title: "Landing/LandingHeroSection",
  component: LandingHeroSection,
  parameters: { layout: "fullscreen" },
  args: { entry: getLandingEntry(false) },
  decorators: [
    (Story) => (
      <div className={`${styles.theme} text-[var(--lp-ink)]`}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LandingHeroSection>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const English: Story = {
  args: { locale: "en", entry: getLandingEntry(false, undefined, "en") },
};
export const Invite: Story = {
  args: { entry: getLandingEntry(false, "/invite/ABC123") },
};
