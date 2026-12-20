import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { VideoWelcomeView } from "./video-welcome-view";

const meta = {
  title: "Landing/VideoWelcomeView",
  component: VideoWelcomeView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col">
        <Story />
      </div>
    ),
  ],
  args: {
    startHref: "/login?next=%2Fhome",
    demoHref: "/login?next=%2Fdemo",
  },
} satisfies Meta<typeof VideoWelcomeView>;
export default meta;

/** 動画から初めて来た人。 */
export const Default: StoryObj<typeof meta> = {};
