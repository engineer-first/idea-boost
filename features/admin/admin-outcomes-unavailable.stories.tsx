import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AdminOutcomesUnavailable } from "./admin-outcomes-unavailable";

const meta = {
  title: "Admin/AdminOutcomesUnavailable",
  component: AdminOutcomesUnavailable,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AdminOutcomesUnavailable>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
