import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { reflectionSharedFixture } from "@/contracts/outcome-reflection.fixture";
import { AI_HANDOFF_ROUTES, buildAiHandoffPrompt } from "../logic/ai-handoff";
import { AiHandoffLinks } from "./ai-handoff-links";

const meta = {
  title: "Room/AiHandoffLinks",
  component: AiHandoffLinks,
  args: {
    prompt: buildAiHandoffPrompt("pitch", reflectionSharedFixture(), "ja"),
    services: AI_HANDOFF_ROUTES.pitch,
    status: null,
    onOpen: () => {},
  },
} satisfies Meta<typeof AiHandoffLinks>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Opened: Story = {
  args: { status: { service: "chatgpt", delivery: "send", copied: true } },
};
export const PasteNeeded: Story = {
  args: { status: { service: "gemini", delivery: "paste", copied: true } },
};
export const CopyFailed: Story = {
  args: { status: { service: "gemini", delivery: "paste", copied: false } },
};
export const TooLongForUrl: Story = {
  args: {
    services: AI_HANDOFF_ROUTES.competition,
    prompt: "長い依頼文".repeat(600),
  },
};
