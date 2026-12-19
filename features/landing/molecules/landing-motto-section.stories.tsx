import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingMottoSection } from "./landing-motto-section";

/** 実演が始まる時は LP のスクロール（data-testid="landing-scroll"）の中で決まるので、その形で包む。 */
const meta = {
  title: "Landing/LandingMottoSection",
  component: LandingMottoSection,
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
} satisfies Meta<typeof LandingMottoSection>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const English: Story = { args: { locale: "en" } };
