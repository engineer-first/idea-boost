import type {
  CompletedBoardResponse,
  CompletedRoom,
  CompletedScene,
  CompletedSceneKind,
} from "../../contracts/completed-rooms";
import type { AiOutcome } from "../../contracts/outcome-prd";
import type { SharedOutcomeSnapshot } from "../../contracts/shared-outcomes";
import { getBoardMode } from "./board-mode-store";
import { getFlowSteps, hasArrangedFlowSteps } from "./flow-steps";
import { finalizeInvestment } from "./free-investment";
import { getFreePresentation } from "./free-presentation";
import { getIdeaMapSettings } from "./idea-map-settings";
import type { ProgressHistoryStorage } from "./progress-history";
import { deletionRecord, retentionMs } from "./retention";
import { getRoomName } from "./room-name";
import { readOutcomeState } from "./shared-outcomes";
import { getStartPhase } from "./start-phase-store";

type FixedScene = {
  kind: CompletedSceneKind;
  recordId: string | null;
  recordedAt: number | null;
  missing: boolean;
};
type CompletionRow = {
  id: number;
  room_id: string;
  completed_at: number;
  expires_at: number;
  decisions_json: string | null;
  scenes_json: string | null;
  viewers_json: string | null;
  participant_count: number | null;
  retry_at: number | null;
  deleted: number;
};
const sceneTransitions: Array<{
  kind: CompletedSceneKind;
  phase: number;
  step: number;
  nextPhase: number | null;
  nextStep: number | null;
}> = [
  { kind: "problem-grouping", phase: 1, step: 3, nextPhase: 1, nextStep: 4 },
  { kind: "problem-decision", phase: 1, step: 5, nextPhase: 2, nextStep: 1 },
  { kind: "question-decision", phase: 2, step: 4, nextPhase: 3, nextStep: 1 },
  { kind: "idea-mapping", phase: 3, step: 3, nextPhase: 3, nextStep: 4 },
  { kind: "idea-decision", phase: 3, step: 5, nextPhase: null, nextStep: null },
];
// 自由に並べたルームの場面は、位置でなくステップの種類で、そのフェーズで最後に通った記録を使う。
// アイデアの決定の場面は、完了した時の記録（最後のステップがどの種類でも）。
const SCENE_KINDS: Record<CompletedSceneKind, string> = {
  "problem-grouping": "group",
  "problem-decision": "decide",
  "question-decision": "decide",
  "idea-mapping": "map",
  "idea-decision": "decide",
};
function arrangedSceneRecord(
  sql: SqlStorage,
  scene: (typeof sceneTransitions)[number],
): { id: string; exited_at: number; save_status: string } | undefined {
  if (scene.nextPhase === null)
    return sql
      .exec<{ id: string; exited_at: number; save_status: string }>(
        "SELECT id,exited_at,save_status FROM progress_history WHERE action='complete' ORDER BY sequence DESC LIMIT 1",
      )
      .toArray()[0];
  return sql
    .exec<{ id: string; exited_at: number; save_status: string }>(
      "SELECT id,exited_at,save_status FROM progress_history WHERE json_extract(phase_json,'$.phase')=? AND json_extract(phase_json,'$.stepKind')=? AND action='next' ORDER BY sequence DESC LIMIT 1",
      scene.phase,
      SCENE_KINDS[scene.kind],
    )
    .toArray()[0];
}

type SceneRecordRow = { id: string; exited_at: number; save_status: string };
// 2軸のステップを外した流れでも、アイデアの共有では 2軸に置く。その共有を終えた時の記録を 2軸の場面にする。
function ideaShareRecord(sql: SqlStorage): SceneRecordRow | undefined {
  return sql
    .exec<SceneRecordRow>(
      "SELECT id,exited_at,save_status FROM progress_history WHERE json_extract(phase_json,'$.phase')=3 AND action='next' AND (json_extract(phase_json,'$.stepKind')='share' OR (json_extract(phase_json,'$.stepKind') IS NULL AND json_extract(phase_json,'$.step')=2)) ORDER BY sequence DESC LIMIT 1",
    )
    .toArray()[0];
}
/**
 * 完了時に固めた場面を、そのルームの流れに合わせて読む（流れは完了後に変わらない）。
 * 流れで通らなかった場面（外した整理など）は出さない。2軸を外した流れは、共有で 2軸に置いた盤面を 2軸の場面にする。
 * 記録の無い場面は、ルームに進んだ記録があれば「保存できなかった」、無ければ導入前のルームとする。
 */
function resolveScenes(
  sql: SqlStorage,
  scenes: readonly FixedScene[],
): FixedScene[] {
  if (getBoardMode(sql) === "free") return [...scenes];
  const steps = getFlowSteps(sql);
  const passes = (phase: number, kind: string) =>
    steps.some((step) => step.phase === phase && step.kind === kind);
  const recorded =
    sql
      .exec(
        "SELECT 1 FROM progress_history WHERE action IS NOT NULL AND action<>'complete' LIMIT 1",
      )
      .toArray().length > 0;
  const unrecorded = (scene: FixedScene): FixedScene =>
    recorded ? { ...scene, missing: true } : scene;
  return scenes.flatMap((scene): FixedScene[] => {
    if (scene.recordId || scene.kind === "idea-decision") return [scene];
    const transition = sceneTransitions.find((t) => t.kind === scene.kind);
    if (!transition) return [];
    if (passes(transition.phase, SCENE_KINDS[scene.kind]))
      return [unrecorded(scene)];
    if (scene.kind !== "idea-mapping" || !passes(3, "share")) return [];
    const row = ideaShareRecord(sql);
    return [
      row
        ? {
            kind: scene.kind,
            recordId: row.id,
            recordedAt: row.exited_at,
            missing: row.save_status === "missing",
          }
        : unrecorded(scene),
    ];
  });
}

export function readCompletion(sql: SqlStorage): CompletionRow | null {
  return (
    sql
      .exec<CompletionRow>("SELECT * FROM completed_room WHERE id=1")
      .toArray()[0] ?? null
  );
}
export function isRoomClosed(sql: SqlStorage): boolean {
  const outcome = readOutcomeState(sql);
  return (
    sql.exec("SELECT closed FROM room_creation_marker WHERE id=1").toArray()[0]
      ?.closed === 1 ||
    readCompletion(sql) !== null ||
    outcome?.disbanded === 1 ||
    Boolean(outcome && outcome.expires_at <= Date.now()) ||
    sql.exec("SELECT outcome_published FROM room_state WHERE id=1").toArray()[0]
      ?.outcome_published === 1
  );
}
// preserveSharedOutcome の transactionSync 内で、終端履歴を書いた直後にだけ呼ぶ。
export function fixCompletion(
  sql: SqlStorage,
  snapshot: SharedOutcomeSnapshot,
  now: number,
): void {
  if (readCompletion(sql)) return;
  // 通った決定のステップの分だけ決定が要る。流れに沿った部屋は決定を外せないので、
  // 始めたフェーズから 3 までの件数。フリーボードから進んだ部屋は 3-5 の決めたアイデアだけ。
  const freeBoard = getBoardMode(sql) === "free";
  const startPhase = freeBoard ? 3 : getStartPhase(sql);
  // 自由に並べたルーム（ADR 0045）は、決定の無いフェーズがあっても完了できる。
  const arranged = !freeBoard && hasArrangedFlowSteps(sql);
  const requiredPhases = arranged
    ? []
    : [1, 2, 3].filter((phase) => phase >= startPhase);
  if (
    !requiredPhases.every((phase) =>
      snapshot.decisions.some((d) => d.phase === phase),
    )
  )
    throw new Error("確定した決定が揃っていません。");
  const outcome = readOutcomeState(sql);
  if (!outcome || outcome.disbanded)
    throw new Error("完了記録の保存先がありません。");
  // フリーボードから進んだ部屋は、整理・課題・問い・2軸を通らないので、アイデアの決定の場面だけを残す。
  // アイデアから始めた部屋は、通らなかった課題・問いのフェーズの場面を残さない。
  const scenes: FixedScene[] = sceneTransitions
    .filter((t) => !freeBoard || t.kind === "idea-decision")
    .filter((t) => t.phase >= startPhase)
    .map((t) => {
      const row = arranged
        ? arrangedSceneRecord(sql, t)
        : sql
            .exec<{ id: string; exited_at: number; save_status: string }>(
              `SELECT id,exited_at,save_status FROM progress_history WHERE json_extract(phase_json,'$.phase')=? AND json_extract(phase_json,'$.step')=? AND action=? AND (? IS NULL OR (json_extract(next_phase_json,'$.phase')=? AND json_extract(next_phase_json,'$.step')=?)) ORDER BY sequence DESC LIMIT 1`,
              t.phase,
              t.step,
              t.nextPhase === null ? "complete" : "next",
              t.nextPhase,
              t.nextPhase,
              t.nextStep,
            )
            .toArray()[0];
      return {
        kind: t.kind,
        recordId: row?.id ?? null,
        recordedAt: row?.exited_at ?? null,
        missing: row?.save_status === "missing",
      };
    });
  const viewers = sql
    .exec<{ user_id: string }>(
      "SELECT user_id FROM members UNION SELECT user_id FROM retained_outcome_participants ORDER BY user_id",
    )
    .toArray()
    .map((r) => r.user_id);
  const decisions = snapshot.decisions.map(({ phase, noteId, content }) => ({
    phase,
    noteId,
    content,
  }));
  sql.exec(
    "INSERT INTO completed_room(id,room_id,completed_at,expires_at,decisions_json,scenes_json,viewers_json,participant_count,retry_at) VALUES(1,?,?,?,?,?,?,?,?)",
    outcome.room_id,
    now,
    now + retentionMs(sql),
    JSON.stringify(decisions),
    JSON.stringify(scenes),
    JSON.stringify(viewers),
    // 閲覧権は後で本人が外せるので、人数は完了したときの数で残す。
    viewers.length,
    now + 1000,
  );
  sql.exec("DELETE FROM retained_outcome_participants");
  sql.exec("DELETE FROM pending_phase_transition");
  sql.exec("DELETE FROM sharing_state");
  // フリーボードのまま完了しても、投資の途中の額は捨てずに合計へ畳む（ADR 0049）。
  const presentation = getFreePresentation(sql);
  if (presentation) finalizeInvestment(sql, presentation);
  sql.exec("DELETE FROM free_presentation");
  sql.exec("DELETE FROM free_investment_entries");
  sql.exec("DELETE FROM free_investment_eligible");
  sql.exec("DELETE FROM free_investment_departed");
  sql.exec(
    "UPDATE timer_state SET status='idle',ends_at=NULL,remaining_ms=NULL,duration_ms=NULL WHERE id=1",
  );
}
export class CompletedRoomStorage {
  private flushPromise: Promise<void> | null = null;
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly db: D1Database,
    private readonly history: ProgressHistoryStorage,
  ) {}
  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }
  // 退出と同じtransactionSyncで呼び、外部索引より先に取得権を失効させる。
  revokeViewer(userId: string): void {
    const row = readCompletion(this.sql);
    if (!row?.viewers_json || row.deleted) return;
    const viewers = JSON.parse(row.viewers_json) as string[];
    if (!viewers.includes(userId)) return;
    this.sql.exec(
      "UPDATE completed_room SET viewers_json=?,retry_at=? WHERE id=1",
      JSON.stringify(viewers.filter((viewer) => viewer !== userId)),
      Date.now() + 1000,
    );
  }
  /** 閲覧者だけに、成果の識別と期限を返す。次の一歩など成果に付く記録の認可に使う。 */
  viewer(userId: string): {
    roomId: string;
    expiresAt: number;
    decisions: CompletedRoom["decisions"];
  } | null {
    const row = this.authorized(userId);
    if (!row?.decisions_json) return null;
    return {
      roomId: row.room_id,
      expiresAt: row.expires_at,
      decisions: JSON.parse(row.decisions_json) as CompletedRoom["decisions"],
    };
  }
  /** 今見返せる人と見返しの期限。運営の即時削除で、消したことを本人に伝える印に使う。 */
  liveViewers(): { userIds: string[]; expiresAt: number } | null {
    const row = readCompletion(this.sql);
    if (
      !row ||
      row.deleted ||
      row.expires_at <= Date.now() ||
      !row.viewers_json
    )
      return null;
    return {
      userIds: JSON.parse(row.viewers_json) as string[],
      expiresAt: row.expires_at,
    };
  }
  private authorized(userId: string): CompletionRow | null {
    const row = readCompletion(this.sql);
    if (
      !row ||
      row.deleted ||
      row.expires_at <= Date.now() ||
      !row.viewers_json ||
      !(JSON.parse(row.viewers_json) as string[]).includes(userId)
    )
      return null;
    return row;
  }
  private async describe(scene: FixedScene): Promise<CompletedScene> {
    if (scene.missing)
      return {
        kind: scene.kind,
        recordedAt: scene.recordedAt,
        status: "missing",
      };
    if (!scene.recordId)
      return { kind: scene.kind, recordedAt: null, status: "before-recording" };
    const record = await this.history.get(scene.recordId);
    return {
      kind: scene.kind,
      recordedAt: scene.recordedAt,
      status:
        record?.saveStatus === "open"
          ? "missing"
          : (record?.saveStatus ?? "missing"),
    };
  }
  async get(userId: string): Promise<CompletedRoom | null> {
    const row = this.authorized(userId);
    if (!row?.decisions_json || !row.scenes_json) return null;
    const decisions = JSON.parse(
      row.decisions_json,
    ) as CompletedRoom["decisions"];
    const scenes = await Promise.all(
      resolveScenes(this.sql, JSON.parse(row.scenes_json) as FixedScene[]).map(
        (scene) => this.describe(scene),
      ),
    );
    if (!this.authorized(userId)) return null;
    const theme = getRoomName(this.sql)?.trim();
    return {
      roomId: row.room_id,
      ...(theme ? { theme } : {}),
      completedAt: row.completed_at,
      expiresAt: row.expires_at,
      idea: decisions.find((d) => d.phase === 3)?.content ?? "",
      decisions,
      scenes,
      ...(row.participant_count === 1 ? { solo: true as const } : {}),
    };
  }
  /**
   * 本人がつないだ AI に渡す、決めた内容。決めていない課題・問いは項目ごと入れず、
   * フリーボードやアイデアから始めた部屋は、決めたときの板の付箋（外したもの・空・決めた案を除く）を添える。
   * 課題・問いが無い分、ほかに出た案が AI の手がかりになる。
   */
  async aiOutcome(userId: string): Promise<AiOutcome | null> {
    const room = await this.get(userId);
    if (!room) return null;
    const decided = (phase: number) => {
      const content = room.decisions
        .find((decision) => decision.phase === phase)
        ?.content.trim();
      return content ? content : undefined;
    };
    const issue = decided(1);
    const question = decided(2);
    const outcome: AiOutcome = {
      ...(issue ? { issue } : {}),
      ...(question ? { question } : {}),
      idea: room.idea,
    };
    if (getBoardMode(this.sql) !== "free" && getStartPhase(this.sql) !== 3)
      return outcome;
    const decidedIds = new Set(room.decisions.map((d) => d.noteId));
    const scene = await this.board(userId, "idea-decision");
    if (!this.authorized(userId)) return null;
    return {
      ...outcome,
      boardNotes: (scene?.board?.notes ?? [])
        .filter(
          (note) =>
            !note.excluded && note.content.trim() && !decidedIds.has(note.id),
        )
        .map((note) => note.content.trim()),
    };
  }
  async board(
    userId: string,
    kind: CompletedSceneKind,
  ): Promise<CompletedBoardResponse | null> {
    const row = this.authorized(userId);
    if (!row?.scenes_json) return null;
    const selected = resolveScenes(
      this.sql,
      JSON.parse(row.scenes_json) as FixedScene[],
    ).find((s) => s.kind === kind);
    if (!selected) return null;
    const scene = await this.describe(selected);
    const record =
      selected.recordId && scene.status === "saved"
        ? await this.history.get(selected.recordId)
        : null;
    if (!this.authorized(userId)) return null;
    if (!record?.snapshot || scene.recordedAt === null)
      return { scene, board: null };
    const phase = sceneTransitions.find((s) => s.kind === kind)?.phase ?? 1;
    const snapshot = record.snapshot;
    const notes = snapshot.notes
      .filter((n) => n.phase === phase)
      .map(({ id, content, x, y, color, fontSize, stackOrder, excluded }) => ({
        id,
        content,
        x,
        y,
        color,
        fontSize,
        stackOrder,
        excluded,
      }));
    const ids = new Set(notes.map((n) => n.id));
    return {
      scene,
      board: {
        kind,
        recordedAt: scene.recordedAt,
        phase,
        notes,
        groups: snapshot.groups
          .map(({ id, name, noteIds }) => ({
            id,
            name,
            noteIds: noteIds.filter((id) => ids.has(id)),
          }))
          .filter((g) => g.noteIds.length > 0),
        ideaMapSizeLevel: snapshot.ideaMapSizeLevel,
        layout:
          phase === 3 && getBoardMode(this.sql) !== "free"
            ? ("map" as const)
            : ("board" as const),
        // 軸の設定は開始待ちでしか変えられないので、いまの値が記録したときの値と同じ。
        ideaMapSettings: getIdeaMapSettings(this.sql),
        decisions: snapshot.decisions
          .filter((d) => d.phase === phase)
          .map(({ phase, noteId, content }) => ({ phase, noteId, content })),
      },
    };
  }
  async flush(): Promise<void> {
    if (this.flushPromise) return this.flushPromise;
    this.flushPromise = this.flushOnce().finally(() => {
      this.flushPromise = null;
    });
    return this.flushPromise;
  }
  private async flushOnce(): Promise<void> {
    const row = readCompletion(this.sql);
    if (!row || row.deleted) return;
    if (row.expires_at <= Date.now()) {
      await this.expire(row);
      return;
    }
    if (row.retry_at === null || !row.viewers_json) return;
    try {
      const viewers = JSON.parse(row.viewers_json) as string[];
      await this.db.batch([
        this.db
          .prepare("DELETE FROM completed_room_viewers WHERE room_id=?")
          .bind(row.room_id),
        ...viewers.map((userId) =>
          this.db
            .prepare(
              "INSERT INTO completed_room_viewers(user_id,room_id,completed_at,expires_at) VALUES(?,?,?,?) ON CONFLICT(user_id,room_id) DO NOTHING",
            )
            .bind(userId, row.room_id, row.completed_at, row.expires_at),
        ),
      ]);
      await this.db
        .prepare(
          "UPDATE progress_history_snapshots SET expires_at=? WHERE room_id=?",
        )
        .bind(row.expires_at, row.room_id)
        .run();
      if (row.expires_at <= Date.now()) {
        await this.expire(row);
        return;
      }
      // 外部I/O中の退出が更新した閲覧者を、古い投影の成功でackしない。
      this.sql.exec(
        "UPDATE completed_room SET retry_at=NULL WHERE id=1 AND viewers_json=? AND deleted=0",
        row.viewers_json,
      );
    } catch {
      this.sql.exec(
        "UPDATE completed_room SET retry_at=? WHERE id=1",
        Date.now() + 10000,
      );
    }
  }
  private async expire(row: CompletionRow): Promise<void> {
    // ハイバネーション中の接続にも参加者属性を残さない。
    for (const socket of this.ctx.getWebSockets()) {
      socket.serializeAttachment(null);
      try {
        socket.close(4001, "保存期間が終了しました。");
      } catch {
        /* 切断済み */
      }
    }
    try {
      await this.db.batch([
        this.db
          .prepare("DELETE FROM completed_room_viewers WHERE room_id=?")
          .bind(row.room_id),
        this.db
          .prepare("DELETE FROM progress_history_snapshots WHERE room_id=?")
          .bind(row.room_id),
        this.db
          .prepare("DELETE FROM shared_outcomes WHERE room_id=?")
          .bind(row.room_id),
        this.db.prepare("DELETE FROM rooms WHERE id=?").bind(row.room_id),
        deletionRecord(this.db, this.sql, row.room_id, "completed_room"),
      ]);
      this.ctx.storage.transactionSync(() => {
        for (const table of [
          "notes",
          "board_strokes",
          "board_shapes",
          "board_images",
          "board_image_counter",
          "board_branches",
          "touch_screens",
          "ai_card_requests",
          "members",
          "retained_outcome_participants",
          "groups",
          "decisions",
          "note_votes",
          "note_vote_stickers",
          "note_previous_votes",
          "runoff_candidates",
          "note_comments",
          // フリーボードで消した付箋の控え（本文・票・コメントを含む）。
          "deleted_notes",
          "note_content_receipts",
          "note_content_versions",
          "note_content_history",
          "note_appearances",
          "note_bulk_exclusions",
          "used_note_drag_ids",
          "member_color_assignments",
          "member_avatar_assignments",
          "member_display_names",
          "member_account_name_revisions",
          "pending_phase_transition",
          "sharing_state",
          "free_presentation",
          "free_investment_entries",
          "free_investment_eligible",
          "free_investment_result",
          "free_investment_departed",
          "stitch_prompt_drafts",
          "stitch_prompt_examples",
          "writing_interviews",
          // writing_interviews の元の表（写した後も行が残っている）。
          "perspective_questions",
          // 当てはめたグループの名前を含む。
          "note_move_operations",
          "recipe_consultations",
          "ai_requests",
          "ai_listeners",
          "outcome_break_seen",
          "phase_rollback_checkpoints",
          "progress_history_outbox",
          "progress_history",
          "outcome_reflections",
          "outcome_follow_through",
          "outcome_prd_versions",
          "outcome_prd_doc_updates",
          "outcome_graph_answer_edits",
          "outcome_graph_answers",
          "outcome_graph_mockups",
          "outcome_graph_contexts",
          "outcome_graph_anchors",
          "outcome_graph_cards",
          "auto_groupings",
          "near_note_searches",
          "word_swaps",
          // 成果から続けたルームの受付と、続きのルームが持つ決定の写し（ADR 0044）。
          "outcome_continuation",
          "room_continuation",
          "room_continuation_viewers",
        ])
          this.sql.exec(`DELETE FROM ${table}`);
        this.sql.exec(
          "UPDATE shared_outcome_identity SET room_name=NULL,disbanded=1 WHERE id=1",
        );
        this.sql.exec(
          "UPDATE shared_outcome_state SET saved_json=NULL,pending_json=NULL,last_saved_at=NULL,retry_at=NULL WHERE id=1",
        );
        this.sql.exec(
          "UPDATE completed_room SET decisions_json=NULL,scenes_json=NULL,viewers_json=NULL,retry_at=NULL,deleted=1 WHERE id=1",
        );
        this.sql.exec("UPDATE room_owner SET host_id=NULL WHERE id=1");
        this.sql.exec(
          "UPDATE timer_state SET status='idle',ends_at=NULL,remaining_ms=NULL,duration_ms=NULL WHERE id=1",
        );
      });
    } catch {
      this.sql.exec(
        "UPDATE completed_room SET retry_at=? WHERE id=1",
        Date.now() + 60000,
      );
    }
  }
}
