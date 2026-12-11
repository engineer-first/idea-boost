import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  completedRoomDeletedFixture,
  completedRoomFixture,
} from "@/contracts/completed-rooms.fixture";
import appJa from "@/messages/ja/app.json";
import { completedSceneBoardsFixture } from "./completed-history.fixture";
import { CompletedHistoryView } from "./completed-history-view";
import { CompletedOutcomeView } from "./completed-outcome-view";

const meta = {
  title: "CompletedRooms/Outcome",
  component: CompletedOutcomeView,
  parameters: { layout: "fullscreen" },
  args: {
    room: completedRoomFixture(),
    loading: false,
    error: null,
    onRetry: fn(),
    onOpenHistory: fn(),
    // 「盤面を開く」は app/ が room-lifecycle の部品を差し込む。見た目だけ同じボタンを置く。
    openBoard: (
      <Button type="button" className="min-h-11">
        盤面を開く
      </Button>
    ),
  },
  decorators: [
    (Story) => (
      <div className="h-screen">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompletedOutcomeView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 盤面に入らない人（別のルームに参加中など）が読む成果。 */
export const Success: Story = {};
// 1 人（AI の席は数えない）で完了した部屋。見出しで「チーム」と言わない。
export const Solo: Story = {
  args: { room: completedRoomFixture({ solo: true }) },
};
// 検討の経緯を全面で開いた所。場面の盤面と帯は CompletedRooms/History の stories で状態ごとに見る。
export const History: Story = {
  render: function Render(args) {
    const [open, setOpen] = useState(true);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const scenes = args.room?.scenes ?? [];
    return (
      <CompletedOutcomeView
        {...args}
        onOpenHistory={() => setOpen(true)}
        history={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="inset-0 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-0 p-3 [scrollbar-gutter:stable]">
              <DialogTitle className="sr-only">
                {appJa.completedRoomDetail.historyToggle}
              </DialogTitle>
              <CompletedHistoryView
                scenes={scenes}
                boards={completedSceneBoardsFixture(scenes)}
                selectedIndex={selectedIndex}
                onSelect={setSelectedIndex}
                onRetry={fn()}
              />
            </DialogContent>
          </Dialog>
        }
      />
    );
  },
};
export const Loading: Story = { args: { room: null, loading: true } };
export const Unavailable: Story = {
  args: {
    room: null,
    error: "成果を取得できませんでした。再取得をお試しください。",
  },
};
// 管理者が消した成果を開いたとき。再取得しても戻らないので再取得を出さない。
export const DeletedByAdmin: Story = {
  args: {
    room: null,
    deletedAt: completedRoomDeletedFixture().deletedAt,
  },
};
// 本人確認できない・期限切れか本人でないときは、取り直しても同じ結果なので再取得を出さない。
export const IdentityUnavailable: Story = {
  args: {
    room: null,
    error: appJa.completedRoomDetail.identityError,
    onRetry: undefined,
  },
};
export const AccessUnavailable: Story = {
  args: {
    room: null,
    error: appJa.completedRoomDetail.unavailable,
    onRetry: undefined,
  },
};
// フリーボードから進んで決めた部屋。課題・問いは決めていないので、決めたアイデアだけで組み立てる。
export const IdeaOnly: Story = {
  args: {
    room: completedRoomFixture({
      idea: "駅前で朝市を開く",
      decisions: [{ phase: 3, noteId: "idea", content: "駅前で朝市を開く" }],
      scenes: [
        { kind: "idea-decision", recordedAt: 1790683000000, status: "saved" },
      ],
    }),
  },
};
