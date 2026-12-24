import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { fn } from "storybook/test";
import appEn from "@/messages/en/app.json";
import {
  TouchAiForm,
  TouchAiPending,
  type TouchScreenAi,
} from "./touch-ai-form";

const ai: TouchScreenAi = {
  pending: [],
  last: null,
  url: null,
  ask: fn(() => true),
};
const pending = { partId: "h1", cancel: fn() };

const meta = {
  title: "Room/TouchAiForm",
  component: TouchAiForm,
  args: { partId: "h1", ai, disabled: false, onSent: fn(), onClose: fn() },
  decorators: [
    (Story) => (
      <div className="w-64 bg-card">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TouchAiForm>;
export default meta;
type Story = StoryObj<typeof meta>;
const english = (Story: () => ReactNode) => (
  <NextIntlClientProvider locale="en" messages={{ app: appEn }}>
    <Story />
  </NextIntlClientProvider>
);

export const Listening: Story = { name: "待ち受けている自分の AI に頼む" };
export const WithClaude: Story = {
  name: "自分の Claude を開いて頼む",
  args: { ai: { ...ai, url: "#" } },
};
export const Connect: Story = {
  name: "つなぐ前",
  args: { ai: { ...ai, onConnect: fn() } },
};
export const ConnectEnglish: Story = {
  ...Connect,
  name: "つなぐ前（英語）",
  decorators: [english],
};
export const Waiting: Story = {
  name: "AI の受け取りを待っている",
  render: () => <TouchAiPending ai={{ ...ai, url: "#" }} pending={pending} />,
};
export const WaitingEnglish: Story = {
  ...Waiting,
  name: "AI の受け取りを待っている（英語）",
  decorators: [english],
};
export const Working: Story = {
  name: "AI が直している",
  render: () => <TouchAiPending ai={ai} pending={{ partId: "h1" }} />,
};
