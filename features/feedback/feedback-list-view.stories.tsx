import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { buildFeedback } from "@/contracts/feedback.fixture";
import { FeedbackListView } from "./feedback-list-view";

const meta = {
  title: "Feedback/FeedbackListView",
  component: FeedbackListView,
  parameters: { layout: "fullscreen" },
  args: {
    items: [
      buildFeedback(),
      buildFeedback({
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        body: "",
        rating: null,
      }),
    ],
    filters: { kind: "", target: "", from: "", to: "" },
    loading: false,
    error: null,
    nextCursor: "next",
    canReadOutcomes: true,
    onFilter: fn(),
    onRefresh: fn(),
    onRetry: fn(),
    onMore: fn(),
  },
} satisfies Meta<typeof FeedbackListView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const List: Story = {};
// 画面の高さに収まらない件数を、日ごとのまとまりで流して読む。
export const ManyDays: Story = {
  args: {
    items: Array.from({ length: 24 }, (_, index) =>
      buildFeedback({
        id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`,
        target: index % 2 ? "3-1" : "app",
        rating: index % 2 ? null : 4,
        createdAt: Date.UTC(2026, 9, 24 - Math.floor(index / 3), 2),
      }),
    ),
  },
  decorators: [
    (StoryView) => (
      <div className="flex h-dvh flex-col">
        <StoryView />
      </div>
    ),
  ],
};
export const Unclear: Story = {
  args: {
    items: [
      buildFeedback({
        kind: "unclear",
        target: "1-3",
        body: "何を基準に投票するかわからない",
        rating: null,
      }),
    ],
    filters: { kind: "unclear", target: "", from: "", to: "" },
    nextCursor: null,
  },
};
export const LongBody: Story = {
  args: {
    items: [
      buildFeedback({ body: "長い意見の全文を確認できます。".repeat(100) }),
    ],
  },
};
export const Empty: Story = { args: { items: [], nextCursor: null } };
export const Loading: Story = {
  args: { items: [], loading: true, nextCursor: null },
};
// 権限が無いときは、試しても結果の変わらない絞り込み・更新・再試行を出さず、頼む先だけを出す。
export const Unavailable: Story = {
  args: {
    items: [],
    forbidden: true,
    error:
      "意見を読む権限がありません。意見の閲覧権限を持つ管理者に追加を頼んでください。",
    nextCursor: null,
    onRetry: undefined,
  },
};

export const ContinuationError: Story = {
  args: {
    error: "意見を取得できませんでした。再試行してください。",
    canReadOutcomes: false,
  },
};
export const FetchError: Story = {
  args: {
    items: [],
    error: "意見を取得できませんでした。再試行してください。",
    nextCursor: null,
  },
};
