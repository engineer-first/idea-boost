import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { buildContinuationCards } from "@/contracts/canvas-continuation.fixture";
import {
  buildStitchPrompt,
  fillStitchPromptBlank,
  openStitchPromptBlanks,
} from "../logic/stitch-prompt";
import { StitchPromptPanel } from "./stitch-prompt-panel";

const template = buildStitchPrompt(
  buildContinuationCards([
    "部室の備品がどこにあるか分からず、毎回探している",
    "どうすれば、備品の場所と持ち出し中かを誰でもすぐ分かる？",
    "棚に QR を貼り、持ち出しと返却をスマホで 1 タップ記録",
  ]),
  "ja",
);
const filled = ["users", "scene", "look"].reduce(
  (text, blank, index) =>
    fillStitchPromptBlank(
      text,
      blank as "users" | "scene" | "look",
      [
        "写真部の 1 年生",
        "撮影会の前日にレンズを借りるとき",
        "明るく、大きなボタン",
      ][index] as string,
      "ja",
    ),
  template,
);

const meta = {
  title: "Room/StitchPromptPanel",
  component: StitchPromptPanel,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-dvh bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: {
    text: template,
    openBlanks: openStitchPromptBlanks(template, "ja"),
    examples: { status: "idle" },
    requesting: false,
    copyFailed: false,
    openBlocked: false,
    onTextChange: fn(),
    onRequestExamples: fn(),
    onFillBlank: fn(),
    onCopyAndOpen: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof StitchPromptPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

// 開いた直後。決めた内容から組み立てた雛形で、埋める所は黄色の印。
export const Template: Story = { name: "雛形" };

// AI に頼んだ例は、埋める所の横に出し、押すと入る（入った文はそのまま直せる）。
export const ExamplesReady: Story = {
  name: "例が届いた",
  args: {
    examples: {
      status: "ready",
      users: "サークルの部員。週 2 回部室に来る",
      scene: "練習前に三脚を探すとき",
      look: "明るく、片手で押せる大きなボタン",
    },
  },
};

export const ExamplesPending: Story = {
  name: "例を作っている",
  args: { examples: { status: "pending" } },
};

// 作れなかったときも作り直さない。雛形はそのまま使える。
export const ExamplesFailed: Story = {
  name: "例を作れなかった",
  args: { examples: { status: "failed" } },
};

// AI を使えない環境では、例の欄を出さない。
export const WithoutAi: Story = {
  name: "AI を使えない環境",
  args: { examples: null },
};

export const AllFilled: Story = {
  name: "全部埋めた",
  args: { text: filled, openBlanks: [] },
};

export const CopyFailed: Story = {
  name: "コピーできなかった",
  args: { copyFailed: true },
};

export const OpenBlocked: Story = {
  name: "新しいタブを開けなかった",
  args: { openBlocked: true },
};

// スマホ縦は下から出す。
export const Phone: Story = {
  name: "スマホ縦",
  parameters: {
    layout: "fullscreen",
    viewport: { defaultViewport: "mobile1" },
  },
};
