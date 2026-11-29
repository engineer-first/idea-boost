import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";
import { buildNote } from "@/contracts/room-protocol.fixture";
import appEn from "@/messages/en/app.json";
import { StickyNote } from "./sticky-note";

const note = buildNote();

// 英語表示のはんこ（「Selected」）が内側の輪に収まるかを見る。
const inEnglish: Decorator = (Story) => (
  <div lang="en">
    <NextIntlClientProvider locale="en" messages={{ app: appEn }}>
      <Story />
    </NextIntlClientProvider>
  </div>
);

const meta = {
  title: "Notes/StickyNote",
  component: StickyNote,
  decorators: [
    (Story) => (
      <div className="p-24">
        <Story />
      </div>
    ),
  ],
  args: {
    noteId: note.id,
    children: <p className="p-2 text-sm text-amber-950">付箋の本文</p>,
  },
} satisfies Meta<typeof StickyNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Lifted: Story = {
  args: { isLifted: true },
};

export const Decided: Story = {
  args: { isDecided: true },
};

export const DecidedEnglish: Story = {
  args: { isDecided: true },
  decorators: [inEnglish],
};

export const Selected: Story = {
  args: { isSelected: true },
};

export const AdoptionFocused: Story = {
  args: { isAdoptionFocused: true },
};

/** 採用選択中に自分がポインターかフォーカスを合わせた候補。 */
export const DecideHint: Story = {
  args: { isAdoptionFocused: true, showDecideHint: true },
};

export const Excluded: Story = {
  args: { "data-excluded": true },
};

export const DecidedSelected: Story = {
  args: { isDecided: true, isSelected: true },
};
export const FocusedSelected: Story = {
  args: { isAdoptionFocused: true, isSelected: true },
};
export const DecidedFocusedSelected: Story = {
  args: { isDecided: true, isAdoptionFocused: true, isSelected: true },
};

export const ReferenceDecision: Story = {
  args: {
    isDecided: true,
    decisionPresentation: "reference",
    children: (
      <>
        <p className="min-h-0 flex-1 overflow-hidden p-2">
          決定した内容を参照する付箋
        </p>
        <div className="h-16 shrink-0" />
      </>
    ),
  },
};

export const ReferenceDecisionEnglish: Story = {
  ...ReferenceDecision,
  decorators: [inEnglish],
};
