import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { buildOperatorAuditEntry } from "@/contracts/operator-audit.fixture";
import {
  OperatorAuditUnavailableView,
  OperatorAuditView,
} from "./operator-audit-view";

const meta = {
  title: "OperatorAudit/OperatorAuditView",
  component: OperatorAuditView,
  args: {
    entries: [
      buildOperatorAuditEntry({
        id: 5,
        action: "access:grant",
        permission: "shared_outcomes:read",
        targetUserId: "22222222-2222-4222-8222-222222222222",
        targetEmail: "reader@example.test",
      }),
      buildOperatorAuditEntry({
        id: 4,
        action: "shared_outcomes:read",
        actorEmail: "reader@example.test",
        roomId: "0f0e0d0c-0b0a-4000-8000-000000000001",
        roomDisplayId: "R-4829A1",
      }),
      // 表示 ID を持たない前からの記録は、内部の ID で出る。
      buildOperatorAuditEntry({
        id: 3,
        action: "progress_history:read",
        actorEmail: "reader@example.test",
        roomId: "0f0e0d0c-0b0a-4000-8000-000000000002",
      }),
      buildOperatorAuditEntry({ id: 2, action: "shared_outcomes:list" }),
      buildOperatorAuditEntry({ id: 1 }),
    ],
    nextHref: "/admin/audit?cursor=1",
  },
} satisfies Meta<typeof OperatorAuditView>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
export const Empty: StoryObj<typeof meta> = {
  args: { entries: [], nextHref: null },
};
export const Forbidden: StoryObj<typeof meta> = {
  render: () => <OperatorAuditUnavailableView forbidden />,
};
export const Failed: StoryObj<typeof meta> = {
  render: () => <OperatorAuditUnavailableView forbidden={false} />,
};
