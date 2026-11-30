import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { TermsView } from "./terms-view";

const meta = {
  title: "Terms/TermsView",
  component: TermsView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-screen flex-col">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TermsView>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
