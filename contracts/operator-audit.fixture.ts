import type { OperatorAuditEntry } from "./operator-audit";

export function buildOperatorAuditEntry(
  overrides: Partial<OperatorAuditEntry> = {},
): OperatorAuditEntry {
  return {
    id: 1,
    action: "feedback:list",
    actorUserId: "11111111-1111-4111-8111-111111111111",
    actorEmail: "owner@example.test",
    roomId: null,
    roomDisplayId: null,
    permission: null,
    targetUserId: null,
    targetEmail: null,
    createdAt: Date.UTC(2026, 10, 30, 3, 0),
    ...overrides,
  };
}
