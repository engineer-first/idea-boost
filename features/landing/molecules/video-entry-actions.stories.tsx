import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { landingPaperStyle } from "../logic/landing-styles";
import landing from "./landing.module.css";
import { VideoEntryActions } from "./video-entry-actions";

const meta = {
  title: "Landing/VideoEntryActions",
  component: VideoEntryActions,
  decorators: [
    (Story) => (
      <div className={landing.theme} style={landingPaperStyle}>
        <Story />
      </div>
    ),
  ],
  args: {
    startHref: "/login?next=%2Fhome",
    demoHref: "/login?next=%2Fdemo",
  },
} satisfies Meta<typeof VideoEntryActions>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
