import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getLandingEntry } from "../logic/landing-entry";
import { LandingFlowDetails } from "./landing-flow-details";
import { LandingFlowStory } from "./landing-flow-story";

/** 留まるボードは LP のスクロール（data-testid="landing-scroll"）の中で動くので、その形で包む。 */
const meta = {
  title: "Landing/LandingFlowStory",
  component: LandingFlowStory,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <main
        data-testid="landing-scroll"
        className="h-dvh overflow-y-auto bg-[var(--ib-color-canvas)] px-6 sm:px-10"
      >
        <div className="mx-auto max-w-6xl">
          <Story />
        </div>
      </main>
    ),
  ],
  args: {
    locale: "ja",
    after: <LandingFlowDetails entry={getLandingEntry(false)} />,
  },
} satisfies Meta<typeof LandingFlowStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const English: Story = {
  args: {
    locale: "en",
    after: (
      <LandingFlowDetails
        locale="en"
        entry={getLandingEntry(false, undefined, "en")}
      />
    ),
  },
};
