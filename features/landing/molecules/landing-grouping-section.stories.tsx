import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingGroupingSection } from "./landing-grouping-section";

/** 実演が始まる時は LP のスクロール（data-testid="landing-scroll"）の中で決まるので、その形で包む。 */
const meta = {
  title: "Landing/LandingGroupingSection",
  component: LandingGroupingSection,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <main
        data-testid="landing-scroll"
        className={`${styles.theme} h-dvh overflow-y-auto`}
      >
        <Story />
      </main>
    ),
  ],
  args: { locale: "ja" },
} satisfies Meta<typeof LandingGroupingSection>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const English: Story = { args: { locale: "en" } };
