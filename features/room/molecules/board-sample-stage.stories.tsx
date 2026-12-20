import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";
import { listFlowSteps } from "@/contracts/room-flow";
import appEn from "@/messages/en/app.json";
import { boardSampleSceneAt } from "../logic/board-sample-scene";
import {
  type BoardSamplePicture,
  BoardSampleStage,
} from "./board-sample-stage";

// 盤面の見本の絵だけを、場面を止めて見る。ホームの右（幅 440・スマホ縦 358）と
// 流れを組み立てる画面の右で使う。
function flow(key: string, skipped: string[] = []): BoardSamplePicture {
  const scene = boardSampleSceneAt(listFlowSteps(skipped), key);
  if (!scene) throw new Error(`${key} の場面が無い`);
  return { shape: "flow", scene };
}

const meta = {
  title: "Room/BoardSampleStage",
  component: BoardSampleStage,
  args: { picture: flow("1-1"), label: "盤面の見本" },
  decorators: [
    (Story, context) => (
      <div style={{ width: context.parameters.sampleWidth ?? 440 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardSampleStage>;
export default meta;
type Story = StoryObj<typeof meta>;

// 書く：自分だけに見えるマイ付箋。
export const Write: Story = { name: "書く" };
// 共有：盤面に付箋が並ぶ。
export const Share: Story = { name: "共有", args: { picture: flow("1-2") } };
// 英語の問い：4 行になる文も、最後の行まで付箋に収まる。
export const ShareQuestionsEnglish: Story = {
  name: "共有（英語の問い）",
  args: { picture: flow("2-2") },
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
// グループ化：枠と名前が付く。
export const Group: Story = {
  name: "グループ化",
  args: { picture: flow("1-3") },
};
// 2軸評価：軸の上に置く。
export const AxisMap: Story = {
  name: "2軸評価",
  args: { picture: flow("3-3") },
};
// 決定：グループの枠・票のシールの上に、本物と同じはんこが押される。
export const Decide: Story = { name: "決定", args: { picture: flow("1-5") } };
export const DecideNarrow: Story = {
  name: "決定（スマホ縦）",
  args: { picture: flow("1-5") },
  parameters: { sampleWidth: 358 },
};
// 投票とグループ化を外すと、決定の画面に票も枠も無い。
export const DecideWithoutVote: Story = {
  name: "決定（投票・グループ化を外した）",
  args: { picture: flow("1-5", ["1-3", "1-4"]) },
};
// フリーボード：流れを決めず、色の違う付箋を散らす。
export const Free: Story = {
  name: "フリーボード",
  args: { picture: { shape: "free" } },
};
// マインドマップ：真ん中のテーマから枝を伸ばす。
export const MindMap: Story = {
  name: "マインドマップ",
  args: { picture: { shape: "mindmap" } },
};
export const MindMapNarrow: Story = {
  name: "マインドマップ（スマホ縦）",
  args: { picture: { shape: "mindmap" } },
  parameters: { sampleWidth: 358 },
};
