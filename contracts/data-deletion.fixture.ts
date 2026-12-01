import {
  type DataDeletionRecord,
  DataDeletionRecordSchema,
} from "./data-deletion";

export function buildDataDeletionRecord(
  overrides: Partial<DataDeletionRecord> = {},
): DataDeletionRecord {
  return DataDeletionRecordSchema.parse({
    id: 1,
    roomId: "123e4567-e89b-42d3-a456-426614174000",
    roomDisplayId: "R-4829A1",
    target: "shared_outcome",
    cause: "requested",
    requestedBy: "11111111-1111-4111-8111-111111111111",
    requestedByEmail: "admin@example.co.jp",
    deletedAt: Date.UTC(2026, 10, 30, 3),
    ...overrides,
  });
}
