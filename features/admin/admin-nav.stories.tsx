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
export const Audit: Story = { args: { current: "audit" } };
export const WithoutOutcomes: Story = { args: { outcomes: false } };
// 右端のタブ。スマホ縦の幅で開くと、タブ列が今のタブまで横に送られる（#1631）。
export const Deletions: Story = { args: { current: "deletions" } };
