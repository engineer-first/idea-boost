import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import {
  SKIPPABLE_STEP_KEYS,
  type SkippedSteps,
} from "@/contracts/skipped-steps";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { LobbyFlowGuide, type LobbyFlowGuideProps } from "./lobby-flow-guide";
import styles from "./lobby-flow-guide.stories.module.css";

const meta = {
  title: "Room/LobbyFlowGuide",
  component: LobbyFlowGuide,
  decorators: [
    (Story, context) => (
      <div
        style={{
          width: context.parameters.guideWidth ?? 560,
          height: context.parameters.guideHeight,
          display: "grid",
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LobbyFlowGuide>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Wide: Story = { name: "PC の左パネル幅" };
export const Narrow: Story = {
  name: "スマホ幅",
  parameters: { guideWidth: 328 },
};
// PC の低い画面では文字を小さくせず、パネルの中をスクロールして読む。
export const Short: Story = {
  name: "PC の低い画面",
  parameters: { guideWidth: 547, guideHeight: 482 },
  args: { className: styles.fixedHeight },
};

// 待機室の本番と同じく「◯分」を打ち替えられる。変えると合計と全体の「約◯分」が数え直される。
function EditableGuide(props: LobbyFlowGuideProps) {
  const [stepMinutes, setStepMinutes] = useState<StepMinutesMap>(
    props.stepMinutes ?? {},
  );
  return (
    <LobbyFlowGuide
      {...props}
      stepMinutes={stepMinutes}
      onStepMinutesChange={(step, minutes) =>
        setStepMinutes((current) => ({ ...current, [step]: minutes }))
      }
    />
  );
}

export const EditableMinutes: Story = {
  name: "時間を打ち替えられる",
  args: { stepMinutes: { "1-2": 8 } },
  render: (args) => <EditableGuide {...args} />,
};
export const EditableMinutesDisabled: Story = {
  name: "時間を打ち替えられる（接続待ち）",
  args: {
    stepMinutes: {},
    onStepMinutesChange: () => {},
    stepMinutesDisabled: true,
  },
};

// 2軸評価のステップの下に、軸の名前と背景を選ぶ入口が出る。選ぶとステップ名も同じ軸になる。
function EditableIdeaMap(props: LobbyFlowGuideProps) {
  const [settings, setSettings] = useState<IdeaMapSettings>(
    props.ideaMapSettings ?? DEFAULT_IDEA_MAP_SETTINGS,
  );
  return (
    <LobbyFlowGuide
      {...props}
      ideaMapSettings={settings}
      onIdeaMapSettingsChange={setSettings}
    />
  );
}

export const EditableIdeaMapSettings: Story = {
  name: "2軸の軸と背景を選べる",
  render: (args) => <EditableIdeaMap {...args} />,
};
export const CustomIdeaMapSettingsNarrow: Story = {
  name: "2軸の軸を変えた（スマホ幅）",
  parameters: { guideWidth: 328 },
  args: {
    ideaMapSettings: {
      axisLabels: { y: "ワクワク", x: "できそう" },
      background: "cross",
    },
  },
  render: (args) => <EditableIdeaMap {...args} />,
};

function SkippableSteps(props: LobbyFlowGuideProps) {
  const [skipped, setSkipped] = useState<SkippedSteps>(
    props.skippedSteps ?? [],
  );
  return (
    <LobbyFlowGuide
      {...props}
      skippedSteps={skipped}
      onSkipToggle={(key) =>
        setSkipped((current) =>
          SKIPPABLE_STEP_KEYS.filter((candidate) =>
            candidate === key
              ? !current.includes(candidate)
              : current.includes(candidate),
          ),
        )
      }
      onStepMinutesChange={() => {}}
    />
  );
}

export const SkippableStepsWide: Story = {
  name: "ステップを外せる",
  args: { skippedSteps: ["1-3", "3-3"] },
  render: (args) => <SkippableSteps {...args} />,
};
export const SkippableStepsNarrow: Story = {
  name: "ステップを外せる（スマホ幅）",
  parameters: { guideWidth: 328 },
  args: { skippedSteps: ["1-4", "2-3"] },
  render: (args) => <SkippableSteps {...args} />,
};

// 同じ種類が 2 つ以上外れていると、部品を押したときに入る所を選ぶ。
export const SkippableStepsSameKind: Story = {
  name: "ステップを外せる（投票を 3 つ外した）",
  args: { skippedSteps: ["1-4", "2-3", "3-4"] },
  render: (args) => <SkippableSteps {...args} />,
};
// 変えられない間（変更の返事待ちなど）は、部品・＋・×を止め、行も持てない。
export const SkippableStepsDisabled: Story = {
  name: "ステップを外せる（変えられない間）",
  args: { skippedSteps: ["1-3", "3-3"], skipDisabled: true },
  render: (args) => <SkippableSteps {...args} />,
};

// 流れを組み立てる画面。行を選ぶと、そのステップのルームの画面を見本で見せる。
// 広い幅では一覧の右、狭い幅では選んだ行の下に出す。
export const BoardSampleWide: Story = {
  name: "盤面の見本",
  parameters: { guideWidth: 1080 },
  args: { skippedSteps: [], boardSample: true },
  render: (args) => <SkippableSteps {...args} />,
};
export const BoardSampleNarrow: Story = {
  name: "盤面の見本（スマホ幅）",
  parameters: { guideWidth: 358 },
  args: { skippedSteps: [], boardSample: true },
  render: (args) => <SkippableSteps {...args} />,
};
// スマホ幅で通しで見るの途中。縮めた予告の帯が見本の枠に収まるか。
export const BoardSampleNarrowPlaying: Story = {
  name: "盤面の見本（スマホ幅・通しで見る）",
  parameters: { guideWidth: 358 },
  args: { skippedSteps: [], boardSample: true },
  render: (args) => <SkippableSteps {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "通しで見る" }));
    await canvas.findByTestId("advance-notice-band", undefined, {
      timeout: 4000,
    });
  },
};

// 進め方を選ぶ。開始待ちの中の参加者なら誰でも選べ、全員の画面に同じ選択が出る。
export const BoardModeFlow: Story = {
  name: "進め方：課題からアイデアまで",
  args: {
    boardMode: "flow",
    onBoardModeChange: () => {},
    onStartPhaseChange: () => {},
  },
};
// アイデアだけ出すを選ぶと、全体の流れにアイデアのフェーズだけを並べ、AI への相談は出さない。
export const BoardModeIdeasOnly: Story = {
  name: "進め方：アイデアだけ出す",
  args: {
    boardMode: "flow",
    startPhase: 3,
    onBoardModeChange: () => {},
    onStartPhaseChange: () => {},
  },
};
// 始めるフェーズを扱えないサーバーにつながっている間は、アイデアだけ出すを押せない。
export const BoardModeIdeasUnavailable: Story = {
  name: "進め方：アイデアだけ出すを選べない",
  args: { boardMode: "flow", onBoardModeChange: () => {} },
};
// フリーボードを選ぶと、全体の流れの代わりに短い説明だけを出す。
export const BoardModeFree: Story = {
  name: "進め方：フリーボード",
  args: {
    boardMode: "free",
    onBoardModeChange: () => {},
    boardFeatures: { pen: true },
    onBoardFeaturesChange: () => {},
    noteStyle: "sticky",
    onNoteStyleChange: () => {},
  },
};
// 付箋の形でふきだし型を選んだところ。
export const BoardModeFreeBubble: Story = {
  name: "進め方：フリーボード（ふきだし型）",
  args: {
    boardMode: "free",
    onBoardModeChange: () => {},
    boardFeatures: { pen: true },
    onBoardFeaturesChange: () => {},
    noteStyle: "bubble",
    onNoteStyleChange: () => {},
  },
};
// 使う道具からペンを外したところ。
export const BoardModeFreePenOff: Story = {
  name: "進め方：フリーボード（ペンなし）",
  args: {
    boardMode: "free",
    onBoardModeChange: () => {},
    boardFeatures: { pen: false },
    onBoardFeaturesChange: () => {},
  },
};
// つながっていない間などは選べない（破線）。選んでいる方は太字で分かる。
export const BoardModeDisabled: Story = {
  name: "進め方：選べない",
  args: {
    boardMode: "free",
    onBoardModeChange: () => {},
    boardModeDisabled: true,
  },
};
