import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import styles from "./landing.module.css";
import { LandingHeaderCodeEntry } from "./landing-header-code-entry";

const meta = {
  title: "Landing/LandingHeaderCodeEntry",
  component: LandingHeaderCodeEntry,
  args: { navigate: fn() },
  decorators: [
    (Story) => (
      <div
        className={`${styles.theme} flex h-64 justify-end bg-[var(--lp-surface)] p-6 text-[var(--lp-ink)]`}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LandingHeaderCodeEntry>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};
export const Open: Story = { args: { defaultOpen: true } };
export const English: Story = { args: { locale: "en", defaultOpen: true } };
export const OpenAndClose: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "コードで参加" }));
    await expect(
      canvas.getByRole("textbox", { name: "招待コードをお持ちの方" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect(
      canvas.queryByRole("textbox", { name: "招待コードをお持ちの方" }),
    ).toBeNull();
  },
};
