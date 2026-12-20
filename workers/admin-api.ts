import { PERMISSIONS } from "../contracts/access";
import { readAccessControls } from "../contracts/access-controls";
import {
  ADMIN_EXPIRING_SOON_DAYS,
  ADMIN_EXPORT_LIMIT,
  type AdminContext,
  type AdminExportFormat,
  AdminExportQuerySchema,
  type AdminFeedbackSummary,
  type AdminOverview,
  type AdminPeriod,
  AdminPeriodSchema,
  type AdminUsage,
} from "../contracts/admin-overview";
import {
  type DataDeletionList,
  DataDeletionQuerySchema,
  type DataDeletionRecord,
} from "../contracts/data-deletion";
import { readDeploymentSettings } from "../contracts/deployment-settings";
import { FEEDBACK_KINDS, FeedbackKindSchema } from "../contracts/feedback";
import { OPERATOR_AUDIT_ACTIONS } from "../contracts/operator-audit";
import { getRoomPhaseLabel } from "../contracts/phase";
import type { SharedOutcomeRecord } from "../contracts/shared-outcomes";
import type { ApiWorkerEnv } from "./api-worker";
import { hasPermission } from "./lib/access";
import { namedDurableObject } from "./lib/durable-object-location";
import { operatorAuditStatement } from "./operator-audit";

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const VISIBLE = "creation_visibility IN ('published','legacy')";
const NOT_DEMO = "COALESCE(json_extract(snapshot_json,'$.demo'),0)=0";
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
// Excel で文字化けしないよう、CSV の先頭に付ける。
const UTF8_BOM = String.fromCharCode(0xfeff);
const PHASE_NAMES = ["課題", "問い", "アイデア"] as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...PRIVATE_HEADERS },
  });
}

// 一覧の検索と同じく、日付は日本時間の0時で区切り、終了日はその日の終わりまで含める。
function periodRange({ from, to }: AdminPeriod): [number, number] {
  return [
    Date.parse(`${from}T00:00:00+09:00`),
    Date.parse(`${to}T00:00:00+09:00`) + DAY_MS,
  ];
}

export async function handleAdminOverview(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
  now = Date.now(),
): Promise<Response> {
  if (request.method !== "GET")
    return json({ error: "読み取り専用です。" }, 405);
  const period = AdminPeriodSchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!period.success) return json({ error: "期間を確認してください。" }, 400);
  const permissions = await readPermissions(env.DB, userId);
  const { readSharedOutcomes, readFeedback } = permissions;
  const range = periodRange(period.data);
  const body: AdminOverview = {
    permissions,
    outcomeContent: readDeploymentSettings(env).operatorOutcomeAccess,
    usage: readSharedOutcomes ? await readUsage(env.DB, range, now) : null,
    feedback: readFeedback
      ? await readFeedbackSummary(env.DB, range, now)
      : null,
  };
  return json(body);
}

async function readUsage(
  db: D1Database,
  [start, end]: [number, number],
  now: number,
): Promise<AdminUsage> {
  // D1 にある投影だけで数える。ルームごとの RoomDO は呼ばない。
  // 完了後の続きのルーム（ADR 0044）は元のルームの続きなので、別の利用として数えない。
  // 展示のデモのルームも、ふつうの利用ではないので数えない。
  const rows = await db
    .prepare(
      `SELECT s.last_used_at,
        json_extract(s.snapshot_json,'$.participantCount') AS participants,
        EXISTS(SELECT 1 FROM json_each(s.snapshot_json,'$.decisions') d WHERE json_extract(d.value,'$.phase')=3) AS decided,
        (SELECT MIN(json_extract(p.snapshot_json,'$.capturedAt')) FROM progress_history_snapshots p WHERE p.room_id=s.room_id AND p.expires_at>?1) AS started_at
      FROM shared_outcomes s
      WHERE s.${VISIBLE} AND s.continuation_of IS NULL AND ${NOT_DEMO} AND s.expires_at>?1 AND s.last_used_at>=?2 AND s.last_used_at<?3`,
    )
    .bind(now, start, end)
    .all<{
      last_used_at: number;
      participants: number | null;
      decided: number;
      started_at: number | null;
    }>();
  const usage: AdminUsage = {
    rooms: 0,
    decidedRooms: 0,
    participants: 0,
    roomsWithParticipants: 0,
    byWeekday: Array(7).fill(0),
    byHour: Array(24).fill(0),
    expiringSoon: 0,
  };
  for (const row of rows.results) {
    usage.rooms += 1;
    if (row.decided) usage.decidedRooms += 1;
    if (typeof row.participants === "number") {
      usage.participants += row.participants;
      usage.roomsWithParticipants += 1;
    }
    const local = new Date(
      (row.started_at ?? row.last_used_at) + JST_OFFSET_MS,
    );
    usage.byWeekday[local.getUTCDay()] += 1;
    usage.byHour[local.getUTCHours()] += 1;
  }
  const expiring = await db
    .prepare(
      `SELECT COUNT(*) AS count FROM shared_outcomes WHERE ${VISIBLE} AND continuation_of IS NULL AND ${NOT_DEMO} AND expires_at>? AND expires_at<=?`,
    )
    .bind(now, now + ADMIN_EXPIRING_SOON_DAYS * DAY_MS)
    .first<{ count: number }>();
  usage.expiringSoon = expiring?.count ?? 0;
  return usage;
}

async function readFeedbackSummary(
  db: D1Database,
  [start, end]: [number, number],
  now: number,
): Promise<AdminFeedbackSummary> {
  const rows = await db
    .prepare(
      "SELECT kind, COUNT(*) AS count FROM feedback WHERE expires_at>? AND created_at>=? AND created_at<? GROUP BY kind",
    )
    .bind(now, start, end)
    .all<{ kind: string; count: number }>();
  const byKind = Object.fromEntries(
    Object.keys(FEEDBACK_KINDS).map((kind) => [kind, 0]),
  ) as AdminFeedbackSummary["byKind"];
  let total = 0;
  for (const row of rows.results) {
    const kind = FeedbackKindSchema.safeParse(row.kind);
    if (!kind.success) continue;
    byKind[kind.data] = row.count;
    total += row.count;
  }
  return { total, byKind };
}

export async function handleAdminExport(
  request: Request,
  env: ApiWorkerEnv,
  actorUserId: string,
  now = Date.now(),
): Promise<Response> {
  if (request.method !== "GET")
    return json({ error: "読み取り専用です。" }, 405);
  const query = AdminExportQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success)
    return json({ error: "期間と形式を確認してください。" }, 400);
  const [start, end] = periodRange(query.data);
  const where = `${VISIBLE} AND expires_at>?1 AND last_used_at>=?2 AND last_used_at<?3`;
  const total = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM shared_outcomes WHERE ${where}`,
  )
    .bind(now, start, end)
    .first<{ count: number }>();
  if ((total?.count ?? 0) > ADMIN_EXPORT_LIMIT)
    return json(
      {
        error: `書き出せるのは1回${ADMIN_EXPORT_LIMIT}件までです。期間を分けてください。`,
      },
      422,
    );
  const rows = await env.DB.prepare(
    `SELECT room_id FROM shared_outcomes WHERE ${where} ORDER BY last_used_at DESC, room_id LIMIT ?4`,
  )
    .bind(now, start, end, ADMIN_EXPORT_LIMIT)
    .all<{ room_id: string }>();
  // 画面の詳細と同じ内容にするため、正本の RoomDO から読む。同時に呼ぶ数は抑える。
  const records: SharedOutcomeRecord[] = [];
  for (let index = 0; index < rows.results.length; index += 20) {
    const chunk = await Promise.all(
      rows.results
        .slice(index, index + 20)
        .map((row) =>
          namedDurableObject(env.ROOM_DO, row.room_id).getSharedOutcome(),
        ),
    );
    for (const record of chunk) if (record) records.push(record);
  }
  records.sort(
    (a, b) => b.lastUsedAt - a.lastUsedAt || a.roomId.localeCompare(b.roomId),
  );
  // 書き出しは各ルームの成果を読むことと同じなので、ルームごとに閲覧として記録する。
  // 記録できない書き出しは返さない。
  if (records.length > 0) {
    try {
      await env.DB.batch(
        records.map((record) =>
          operatorAuditStatement(
            env.DB,
            {
              action: OPERATOR_AUDIT_ACTIONS.readSharedOutcome,
              actorUserId,
              roomId: record.roomId,
              roomDisplayId: record.displayId,
            },
            now,
          ),
        ),
      );
    } catch {
      return json(
        { error: "閲覧を記録できませんでした。再試行してください。" },
        503,
      );
    }
  }
  return exportResponse(query.data.format, query.data, records, now);
}

function exportResponse(
  format: AdminExportFormat,
  period: AdminPeriod,
  records: SharedOutcomeRecord[],
  now: number,
): Response {
  const base = `idea-boost-outcomes-${period.from}_${period.to}`;
  const [body, type, extension] =
    format === "csv"
      ? [`${UTF8_BOM}${outcomesToCsv(records)}`, "text/csv", "csv"]
      : [outcomesToMarkdown(records, period, now), "text/markdown", "md"];
  return new Response(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${base}.${extension}"`,
      ...PRIVATE_HEADERS,
    },
  });
}

function formatTime(value: number): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(value);
}

function roomName(record: SharedOutcomeRecord): string {
  return record.name || `ルーム #${record.displayId}`;
}

function decisionOf(record: SharedOutcomeRecord, phase: number): string {
  return (
    record.snapshot?.decisions.find((decision) => decision.phase === phase)
      ?.content ?? ""
  );
}

function statusLabel(record: SharedOutcomeRecord): string {
  return record.status === "confirmed" ? "確定" : "途中";
}

// 表計算ソフトで数式として実行されないよう、先頭の記号を無効化する。
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function outcomesToCsv(records: SharedOutcomeRecord[]): string {
  const header = [
    "ルーム名",
    "ID",
    "状態",
    "到達点",
    "参加人数",
    "最終利用",
    ...PHASE_NAMES,
    "閲覧期限",
  ];
  const lines = records.map((record) =>
    [
      roomName(record),
      record.displayId,
      statusLabel(record),
      getRoomPhaseLabel(record.phase),
      record.participantCount === null ? "" : String(record.participantCount),
      formatTime(record.lastUsedAt),
      ...PHASE_NAMES.map((_, index) => decisionOf(record, index + 1)),
      formatTime(record.expiresAt),
    ]
      .map(csvCell)
      .join(","),
  );
  return `${[header.join(","), ...lines].join("\r\n")}\r\n`;
}

function inline(value: string): string {
  return value.replace(/\s*\r?\n\s*/g, " / ").trim();
}

export function outcomesToMarkdown(
  records: SharedOutcomeRecord[],
  period: AdminPeriod,
  now: number,
): string {
  const lines = [
    `# Idea Boost の成果（${period.from}〜${period.to}）`,
    "",
    `書き出し：${formatTime(now)}　件数：${records.length}件`,
    "",
  ];
  for (const record of records) {
    lines.push(
      `## ${inline(roomName(record))}`,
      "",
      `- ID：${record.displayId}`,
      `- 状態：${statusLabel(record)}（${getRoomPhaseLabel(record.phase)}）`,
      `- 参加人数：${record.participantCount === null ? "未記録" : `${record.participantCount}人`}`,
      `- 最終利用：${formatTime(record.lastUsedAt)}`,
      `- 閲覧期限：${formatTime(record.expiresAt)}`,
      "",
      "### 決定した内容",
      "",
      ...PHASE_NAMES.map(
        (label, index) =>
          `- ${label}：${inline(decisionOf(record, index + 1)) || "未決定"}`,
      ),
      "",
    );
    const notes = (record.snapshot?.notes ?? []).filter(
      (note) => !note.excluded && note.content.trim(),
    );
    if (notes.length === 0) continue;
    lines.push("### 共有付箋", "");
    PHASE_NAMES.forEach((label, index) => {
      const phaseNotes = notes.filter((note) => note.phase === index + 1);
      if (phaseNotes.length === 0) return;
      lines.push(
        `#### ${label}`,
        "",
        ...phaseNotes.map((note) => `- ${inline(note.content)}`),
        "",
      );
    });
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

async function readPermissions(
  db: D1Database,
  userId: string,
): Promise<AdminContext["permissions"]> {
  const [readSharedOutcomes, readFeedback, manageAccess] = await Promise.all([
    hasPermission(db, userId, PERMISSIONS.readSharedOutcomes),
    hasPermission(db, userId, PERMISSIONS.readFeedback),
    hasPermission(db, userId, PERMISSIONS.manageSharedOutcomesAccess),
  ]);
  return { readSharedOutcomes, readFeedback, manageAccess };
}

// GET /api/admin/context — 管理画面が表示を出し分けるための、本人の権限と環境の設定。
export async function handleAdminContext(
  request: Request,
  env: ApiWorkerEnv,
  userId: string,
): Promise<Response> {
  if (request.method !== "GET")
    return json({ error: "読み取り専用です。" }, 405);
  const body: AdminContext = {
    permissions: await readPermissions(env.DB, userId),
    outcomeContent: readDeploymentSettings(env).operatorOutcomeAccess,
    retentionDays: readAccessControls(env).outcomeRetentionDays,
  };
  return json(body);
}

const DELETION_PAGE_SIZE = 50;

// GET /api/admin/deletions — 削除の記録。本文・参加者は元から持たない。
// 管理者資格（shared_outcomes:manage_access）の確認は api-worker が行う。
export async function handleDataDeletions(
  request: Request,
  env: ApiWorkerEnv,
): Promise<Response> {
  if (request.method !== "GET")
    return json({ error: "読み取り専用です。" }, 405);
  const query = DataDeletionQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success) return json({ error: "取得位置が不正です。" }, 400);
  const cursor = query.data.cursor ?? null;
  const rows = await env.DB.prepare(
    "SELECT d.id, d.room_id AS roomId, d.room_display_id AS roomDisplayId, d.target, d.cause, d.requested_by AS requestedBy, u.email AS requestedByEmail, d.deleted_at AS deletedAt FROM data_deletion_records d LEFT JOIN users u ON u.id = d.requested_by WHERE (?1 IS NULL OR d.id < ?1) ORDER BY d.id DESC LIMIT ?2",
  )
    .bind(cursor, DELETION_PAGE_SIZE + 1)
    .all<DataDeletionRecord>();
  const records = rows.results.slice(0, DELETION_PAGE_SIZE);
  const body: DataDeletionList = {
    records,
    nextCursor:
      rows.results.length > DELETION_PAGE_SIZE
        ? (records.at(-1)?.id ?? null)
        : null,
  };
  return json(body);
}
