import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";
import { fn } from "storybook/test";
import { followThroughResponseFixture } from "@/contracts/outcome-follow-through.fixture";
import appEn from "@/messages/en/app.json";
import { draftExperiment } from "../logic/follow-through-tools";
import { MiniExperimentCard } from "./mini-experiment-card";

const data = followThroughResponseFixture();
const meta = {
  title: "Room/MiniExperimentCard",
  component: MiniExperimentCard,
  args: {
    experiment: data.plan.experiment,
    data,
    saving: null,
    feedback: null,
    onSave: fn(),
    onDrafted: fn(),
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MiniExperimentCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** まだ選んでいないとき。学生向けの既定として「5 人に聞く」が選ばれている。 */
export const Default: Story = {};
export const InterviewDraft: Story = {
  args: {
    experiment: {
      method: "interview-five",
      draft: draftExperiment("interview-five", data, "ja"),
    },
  },
};
export const LandingPageDraft: Story = {
  args: {
    experiment: {
      method: "landing-page",
      draft: draftExperiment("landing-page", data, "ja"),
    },
  },
};
export const Saved: Story = {
  args: {
    ...InterviewDraft.args,
    feedback: { section: "experiment", kind: "saved" },
  },
};
/** 英語表示で下書きを入れた後。入れ替えのボタンの文言が長く、狭い幅では2行に折り返す。 */
export const EnglishInterviewDraft: Story = {
  args: {
    experiment: {
      method: "interview-five",
      draft: draftExperiment("interview-five", data, "en"),
    },
  },
  decorators: [
    (Story) => (
      <div lang="en">
        <NextIntlClientProvider locale="en" messages={{ app: appEn }}>
          <Story />
        </NextIntlClientProvider>
      </div>
    ),
  ],
};
