import { type AdminOverview, AdminOverviewSchema } from "./admin-overview";

export function buildAdminOverview(
  overrides: Partial<AdminOverview> = {},
): AdminOverview {
  return AdminOverviewSchema.parse({
    permissions: {
      readSharedOutcomes: true,
      readFeedback: true,
      manageAccess: true,
    },
    outcomeContent: true,
    usage: {
      rooms: 12,
      decidedRooms: 9,
      participants: 46,
      roomsWithParticipants: 10,
      byWeekday: [0, 3, 2, 4, 1, 2, 0],
      byHour: Array.from({ length: 24 }, (_, hour) =>
        hour === 10 ? 4 : hour === 14 ? 5 : hour === 16 ? 3 : 0,
      ),
      expiringSoon: 2,
    },
    feedback: {
      total: 7,
      byKind: { bug: 1, difficult: 2, unclear: 1, want: 2, good: 1 },
    },
    ...overrides,
  });
}
