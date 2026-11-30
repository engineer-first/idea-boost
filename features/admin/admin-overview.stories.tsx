import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AdminOverview } from "./admin-overview";

const meta = {
  title: "Admin/AdminOverview",
  component: AdminOverview,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AdminOverview>;
export default meta;
// 通信の各状態は AdminOverviewView の stories で確認し、この story は実際の取得経路を確認する。
export const Connected: StoryObj<typeof meta> = {};
