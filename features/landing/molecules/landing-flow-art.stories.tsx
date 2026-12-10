import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import styles from "./landing.module.css";
import { LandingFlowArt } from "./landing-flow-art";

const meta = {
  title: "Landing/LandingFlowArt",
  component: LandingFlowArt,
  decorators: [
    (Story) => (
      <div className={`${styles.theme} max-w-2xl p-6 text-[var(--lp-ink)]`}>
        <Story />
      </div>
    ),
  ],
  args: { scene: 0 },
} satisfies Meta<typeof LandingFlowArt>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Issues: Story = {};
export const Question: Story = { args: { scene: 1 } };
export const Ideas: Story = { args: { scene: 2 } };
export const Vote: Story = { args: { scene: 3 } };
export const Decided: Story = { args: { scene: 4 } };
export const English: Story = { args: { scene: 2, locale: "en" } };
