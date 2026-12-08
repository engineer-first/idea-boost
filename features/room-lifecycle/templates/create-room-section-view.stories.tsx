import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  CreateRoomSectionView,
  type CreateRoomSectionViewProps,
} from "./create-room-section-view";

const meta = {
  title: "RoomLifecycle/CreateRoomSection",
  component: CreateRoomSectionView,
  parameters: { layout: "padded" },
  args: {
    pending: false,
    onSubmit: fn(),
  },
  decorators: [
    (Story, context) => (
      <div style={{ width: context.parameters.width ?? 320 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CreateRoomSectionView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// ホームと同じく、主ボタンの下に流れの入口、右に付箋の絵を差し込んだ形。
// 中身は room feature の部品なので、ここでは同じ大きさの置き場だけを見せる（本物は Home/HomeView）。
const pickerSlot = (
  <button type="button" style={{ minHeight: 44, fontSize: 14 }}>
    自分でカスタマイズ
  </button>
);
const sampleSlot = (
  <div
    style={{
      minHeight: 240,
      borderRadius: 12,
      border: "1px solid var(--ib-color-line)",
      background: "var(--ib-color-canvas)",
    }}
  />
);

export const WithSlots: Story = {
  args: { recipePicker: pickerSlot, sample: sampleSlot },
  parameters: { width: 960 },
};

export const WithSlotsNarrow: Story = {
  args: { recipePicker: pickerSlot, sample: sampleSlot },
  parameters: { width: 358 },
};

export const Pending: Story = {
  args: {
    pending: true,
  },
};

export const AllStates: Story = {
  render: () => {
    const states: { label: string; props: CreateRoomSectionViewProps }[] = [
      { label: "Default", props: { pending: false, onSubmit: fn() } },
      { label: "Pending", props: { pending: true, onSubmit: fn() } },
      {
        label: "Failure",
        props: {
          message: "ルームを開けませんでした。もう一度お試しください。",
          onSubmit: fn(),
        },
      },
    ];
    return (
      <div className="flex w-[320px] flex-col gap-8">
        {states.map(({ label, props }) => (
          <div key={label} className="flex flex-col gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              {label}
            </span>
            <CreateRoomSectionView {...props} />
          </div>
        ))}
      </div>
    );
  },
};

export const Failure: Story = {
  args: {
    intentName: "サービスの相談",
    message: "ルームを開けませんでした。もう一度お試しください。",
  },
};

export const TooLong: Story = { args: { intentName: "あ".repeat(31) } };

// ホームと同じ幅では、参加と同じく左に見出し・右に入力を置き、エラーの確保を1行に詰める。
const wide: Story["decorators"] = [
  (Story) => (
    <div style={{ width: 960 }}>
      <Story />
    </div>
  ),
];

export const Wide: Story = { decorators: wide };

export const WideTooLong: Story = {
  args: { intentName: "あ".repeat(31) },
  decorators: wide,
};
