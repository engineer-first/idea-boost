import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getLandingEntry } from "../logic/landing-entry";
import theme from "./landing.module.css";
import { LandingHeroSection } from "./landing-hero-section";
import { LandingJourney } from "./landing-journey";
import { LandingRoomMessages } from "./landing-room-messages";

const entry = getLandingEntry(false);
const englishEntry = getLandingEntry(false, undefined, "en");

/** 盤面は LP のスクロール（data-testid="landing-scroll"）の中で動くので、その形で包む。 */
const meta = {
  title: "Landing/LandingJourney",
  component: LandingJourney,
  parameters: { layout: "fullscreen" },
  args: {
    locale: "ja",
    entry,
    hero: <LandingHeroSection locale="ja" entry={entry} />,
  },
  render: (args) => (
    <LandingRoomMessages locale={args.locale ?? "ja"}>
      <main
        data-testid="landing-scroll"
        lang={args.locale}
        className={`${theme.theme} h-dvh overflow-y-auto pt-[60px]`}
      >
        <LandingJourney {...args} />
      </main>
    </LandingRoomMessages>
  ),
} satisfies Meta<typeof LandingJourney>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const English: Story = {
  args: {
    locale: "en",
    entry: englishEntry,
    hero: <LandingHeroSection locale="en" entry={englishEntry} />,
  },
};
