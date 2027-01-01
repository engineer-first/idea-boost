import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ADVANCE_NOTICE_MS } from "@/contracts/room-protocol";
import { buildMembers } from "@/contracts/room-protocol.fixture";
import { AdvanceNoticeOverlay } from "./advance-notice-overlay";

const ME = "11111111-1111-4111-8111-111111111111";
const members = buildMembers(3, ME);

const meta = {
  title: "Room/AdvanceNoticeOverlay",
  component: AdvanceNoticeOverlay,
  parameters: { layout: "fullscreen" },
  args: {
    notice: {
      noticeId: "99999999-9999-4999-8999-999999999999",
      phaseRevision: 1,
      trigger: "member",
      initiatorUserId: members[1].userId,
      endsAt: 0,
    },
    phase: { kind: "step", phase: 1, step: 1 },
    members,
    currentUserId: ME,
    connectedCount: 3,
    timer: { status: "idle" },
    serverOffsetMs: 0,
    isDisconnected: false,
    onHold: fn(),
    onExtend: fn(),
  },
  render: (args) => (
    <div className="relative h-dvh bg-muted">
      <AdvanceNoticeOverlay
        {...args}
        // 残り時間が減っていく様子を見られるよう、開いた時刻から数える。
        notice={{ ...args.notice, endsAt: Date.now() + ADVANCE_NOTICE_MS }}
      />
    </div>
  ),
} satisfies Meta<typeof AdvanceNoticeOverlay>;

export default meta;
type Story = StoryObj<typeof meta>;

/** ほかの人が進める。押した人の名前を出し、「まって！」で止められる。 */
export const PressedByMember: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      `${members[1].name}さんが進めます`,
    );
    await userEvent.click(canvas.getByRole("button", { name: "まって！" }));
    await expect(args.onHold).toHaveBeenCalledOnce();
  },
};

/** 時間切れ。止める代わりに「＋1分」で 1 回だけ延ばせる。 */
export const TimerEnded: Story = {
  args: {
    notice: { ...meta.args.notice, trigger: "timer", initiatorUserId: null },
    timer: { status: "ended", durationMs: 60_000 },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /1分/ }));
    await expect(args.onExtend).toHaveBeenCalledOnce();
    await expect(args.onHold).not.toHaveBeenCalled();
  },
};

/** 1 人で投票しているとき。時間切れでも延ばさず「まって！」で止める（ADR 0037 の 1 人の例外）。 */
export const SoloVotingTimerEnded: Story = {
  args: {
    ...TimerEnded.args,
    phase: { kind: "step", phase: 1, step: 4 },
    connectedCount: 1,
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "まって！" }),
    ).toBeInTheDocument();
  },
};

/** つながっていない間は、止めるボタンを押せない。 */
export const Disconnected: Story = {
  args: { isDisconnected: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "まって！" }),
    ).toBeDisabled();
  },
};
