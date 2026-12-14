import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { getLandingEntry } from "../logic/landing-entry";
import styles from "./landing.module.css";
import { LandingIssueStart } from "./landing-issue-start";

const meta = {
  title: "Landing/LandingIssueStart",
  component: LandingIssueStart,
  args: { entry: getLandingEntry(false), navigate: fn() },
  decorators: [
    (Story) => (
      <div
        className={`${styles.theme} ${styles.hero} max-w-lg p-6 text-[var(--lp-ink)]`}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LandingIssueStart>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const English: Story = {
  args: { locale: "en", entry: getLandingEntry(false, undefined, "en") },
};
export const Written: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "最近、何に困ってる？" }),
      "作業の切り上げどきが分からない",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "この困りごとで始める" }),
    );
    await expect(args.navigate).toHaveBeenCalledWith(args.entry.href);
  },
};
