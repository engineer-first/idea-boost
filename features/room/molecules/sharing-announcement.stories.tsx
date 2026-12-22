import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { buildSharingState } from "@/contracts/room-protocol.fixture";
import { SharingAnnouncement } from "./sharing-announcement";
import { SharingReactionChoices } from "./sharing-reaction-choices";

const meta = {
  title: "Room/SharingAnnouncement",
  component: SharingAnnouncement,
  args: { member: buildSharingState().order[0] },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="relative h-[600px]">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof SharingAnnouncement>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Self: Story = { args: { isSelf: true } };
/** 自分の番。発表の順番の操作「次の人へ」を案内の右にまとめる（2026-12-04）。 */
export const SelfWithHandOff: Story = {
  args: {
    isSelf: true,
    action: (
      <Button type="button" variant="outline" className="h-10 px-3 text-sm">
        次の人へ
      </Button>
    ),
  },
};
/** 聞く人。「リアクションを送ろう」の右で、そのまま送れる。 */
export const ListenerWithReactions: Story = {
  args: {
    reactions: (
      <SharingReactionChoices
        disabled={false}
        onSendReaction={() => {}}
        large
      />
    ),
  },
};
/** 広い画面で、ひらめの一言を名前の下の行で言う。一言が終わると、同じ行が案内に戻る。 */
export const HostSpeaking: Story = {
  args: {
    ...ListenerWithReactions.args,
    hostMessage: "アイデアを話しながら、2軸マップへ置こう。",
  },
};
/** 長い名前で折り返しても、右の操作は押せる大きさのまま並ぶ。 */
export const MemberLongName: Story = {
  args: {
    member: {
      ...buildSharingState().order[1],
      name: "たかはし みさき（企画チーム）",
    },
  },
};
/** 聞く人から見て発表者の接続が切れているとき。その場でパスできる（#1431）。 */
export const PresenterDisconnected: Story = {
  args: { isDisconnected: true, onPass: () => {} },
};
/**
 * 接続切れの発表者を「パスする」と、送信中はボタンが押せなくなり、少しして次の人の番に移る。
 * 押した後のフォーカスを実ブラウザで確かめる（#1453）。
 */
export const PresenterDisconnectedPassed: Story = {
  render: function Render() {
    const [first, second] = buildSharingState().order;
    const [state, setState] = useState<"waiting" | "sending" | "passed">(
      "waiting",
    );
    return (
      <SharingAnnouncement
        member={state === "passed" ? second : first}
        isDisconnected={state !== "passed"}
        passDisabled={state === "sending"}
        onPass={() => {
          setState("sending");
          setTimeout(() => setState("passed"), 500);
        }}
      />
    );
  },
};
