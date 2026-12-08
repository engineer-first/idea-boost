import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  reflectionPlanFixture,
  reflectionResponseFixture,
  reflectionSharedFixture,
} from "@/contracts/outcome-reflection.fixture";
import { buildAiHandoffPrompt } from "../logic/ai-handoff";
import { OutcomeReflectionView } from "./outcome-reflection-view";

const meta = {
  title: "Room/OutcomeReflection",
  component: OutcomeReflectionView,
  args: {
    section: "research",
    data: reflectionResponseFixture(),
    context: reflectionSharedFixture().context,
    artifact: "質問リスト",
    step: 0,
    editing: false,
    confirming: false,
    busy: null,
    error: null,
    copy: "idle",
    onOpen: () => {},
    onClose: () => {},
    onRefresh: () => {},
    onStep: () => {},
    onContext: () => {},
    onEdit: () => {},
    onCancelEdit: () => {},
    onResearch: () => {},
    onConfirm: () => {},
    onConfirming: () => {},
    onArtifact: () => {},
    onGenerate: () => {},
    onCopy: () => {},
    handoffPurpose: "competition",
    handoffPrompt: buildAiHandoffPrompt(
      "competition",
      reflectionSharedFixture(),
      "ja",
    ),
    handoffStatus: null,
    onHandoffPurpose: () => {},
    onHandoff: () => {},
  },
} satisfies Meta<typeof OutcomeReflectionView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Ready: Story = {};
export const Start: Story = { args: { section: null, data: null } };
export const Empty: Story = {
  args: {
    data: reflectionResponseFixture({
      shared: reflectionSharedFixture({
        revision: 0,
        result: null,
        context: { audience: "", situation: "" },
        generatedAt: null,
      }),
    }),
  },
};
export const Loading: Story = { args: { data: null, busy: "load" } };
export const Generating: Story = { args: { busy: "research" } };
// 制作依頼文ができたとき。作った欄を開いている間だけ知らせる。
export const FinishedArtifact: Story = {
  args: { section: "artifact", finished: "artifact" },
};
// 調べる手順ができたとき。
export const FinishedResearch: Story = {
  args: { finished: "research" },
};
// 制作依頼文を作っている間。何をしているかの文を切り替える。
export const GeneratingArtifact: Story = {
  args: { section: "artifact", busy: "artifact" },
};
export const Failed: Story = {
  args: {
    error: "生成に失敗しました。表示中の手順はそのままに、もう一度試せます。",
  },
};
export const Questions: Story = {
  args: {
    data: reflectionResponseFixture({
      shared: reflectionSharedFixture({
        result: {
          kind: "questions",
          questions: [
            { field: "audience", question: "誰の困りごとを調べたいですか？" },
            { field: "situation", question: "どんなときに困っていますか？" },
          ],
        },
        context: { audience: "", situation: "" },
      }),
    }),
    context: { audience: "", situation: "" },
  },
};
export const LastStep: Story = { args: { step: 2 } };
export const EditConditions: Story = { args: { editing: true } };
export const ConfirmUpdate: Story = {
  args: { editing: true, confirming: true },
};
export const Conflict: Story = {
  args: {
    error: "共通の調査手順が更新されています。最新版を取得してください。",
  },
};
export const NoRecommendation: Story = {
  args: {
    section: "artifact",
    data: reflectionResponseFixture({
      shared: reflectionSharedFixture({
        result: reflectionPlanFixture({
          recommendation: null,
          alternatives: [],
        }),
      }),
    }),
    artifact: "",
  },
};
const savedPrompt = {
  revision: 1,
  artifact: "質問リスト",
  content:
    "最近勉強相手を探した実体験を聞く、中立的な質問リストを作成してください。",
  generatedAt: 1794100000000,
};
/** 作った準備物では「作り直す」を出し、依頼文をそのまま見せる。 */
export const Prompt: Story = {
  args: {
    section: "artifact",
    artifact: "質問リスト",
    data: reflectionResponseFixture({
      selectedArtifact: "質問リスト",
      prompt: savedPrompt,
      prompts: [savedPrompt],
    }),
  },
};
const briefFor = (artifact: string) => ({ ...savedPrompt, artifact });
/** モックアップの依頼文は、画面を作る AI（Stitch など）へ渡す。 */
export const PromptMockup: Story = {
  args: {
    section: "artifact",
    artifact: "モックアップ",
    data: reflectionResponseFixture({
      selectedArtifact: "モックアップ",
      prompt: briefFor("モックアップ"),
      prompts: [briefFor("モックアップ")],
    }),
  },
};
/** 説明するスライドの依頼文は、スライドを作る AI（Gamma など）へ渡す。 */
export const PromptSlides: Story = {
  args: {
    section: "artifact",
    artifact: "説明するスライド",
    data: reflectionResponseFixture({
      selectedArtifact: "説明するスライド",
      prompt: briefFor("説明するスライド"),
      prompts: [briefFor("説明するスライド")],
    }),
  },
};
export const Handoff: Story = { args: { section: "handoff" } };
export const HandoffMockup: Story = {
  args: {
    section: "handoff",
    handoffPurpose: "mockup",
    handoffPrompt: buildAiHandoffPrompt(
      "mockup",
      reflectionSharedFixture(),
      "ja",
    ),
    handoffStatus: { service: "stitch", delivery: "paste", copied: true },
  },
};
