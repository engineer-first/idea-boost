import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AdminNav } from "./admin-nav";

const meta = {
  title: "Admin/AdminNav",
  component: AdminNav,
  parameters: { layout: "fullscreen" },
  args: { current: "overview" },
} satisfies Meta<typeof AdminNav>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Overview: Story = {};
export const Outcomes: Story = { args: { current: "outcomes" } };
export const Access: Story = { args: { current: "access" } };
