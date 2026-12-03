import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { buildAdminOverview } from "@/contracts/admin-overview.fixture";
import { AdminOverviewView } from "./admin-overview-view";

const overview = buildAdminOverview();
const usage = overview.usage as NonNullable<typeof overview.usage>;

const meta = {
  title: "Admin/AdminOverviewView",
  component: AdminOverviewView,
  parameters: { layout: "fullscreen" },
  args: {
    period: { from: "2026-03-02", to: "2026-03-31" },
    preset: 30,
    loading: false,
    error: null,
    overview,
    exporting: null,
    exportError: null,
    onPreset: fn(),
    onCustomPeriod: fn(),
    onRetry: fn(),
    onExport: fn(),
    retentionDays: 180,
  },
} satisfies Meta<typeof AdminOverviewView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {};
export const Loading: Story = { args: { loading: true, overview: null } };
export const Failed: Story = {
  args: {
    overview: null,
    error: "利用状況を取得できませんでした。再試行してください。",
  },
};
// ログイン切れ・期間の誤りは、押しても変わらない再試行を出さない。
export const SignedOut: Story = {
  args: {
    overview: null,
    error: "ログインしてください。",
    onRetry: undefined,
  },
};
export const Empty: Story = {
  args: {
    overview: buildAdminOverview({
      usage: {
        ...usage,
        rooms: 0,
        decidedRooms: 0,
        participants: 0,
        roomsWithParticipants: 0,
        byWeekday: Array(7).fill(0),
        byHour: Array(24).fill(0),
        expiringSoon: 0,
      },
      feedback: {
        total: 0,
        byKind: { bug: 0, difficult: 0, unclear: 0, want: 0, good: 0 },
      },
    }),
  },
};
export const OutcomesOnly: Story = {
  args: {
    overview: buildAdminOverview({
      permissions: {
        readSharedOutcomes: true,
        readFeedback: false,
        manageAccess: false,
      },
      feedback: null,
    }),
  },
};
export const NoPermission: Story = {
  args: {
    overview: buildAdminOverview({
      permissions: {
        readSharedOutcomes: false,
        readFeedback: false,
        manageAccess: false,
      },
      usage: null,
      feedback: null,
    }),
  },
};
export const TooManyToExport: Story = {
  args: {
    overview: buildAdminOverview({ usage: { ...usage, rooms: 240 } }),
  },
};
export const Exporting: Story = { args: { exporting: "csv" } };
export const ExportFailed: Story = {
  args: {
    exportError: "書き出せませんでした。時間をおいて再試行してください。",
  },
};
export const CustomPeriod: Story = {
  args: { preset: null, period: { from: "2026-01-05", to: "2026-02-20" } },
};
// 専用環境で OPERATOR_OUTCOME_ACCESS=disabled のとき。
export const OperatorAccessDisabled: Story = {
  args: { overview: buildAdminOverview({ outcomeContent: false }) },
};
