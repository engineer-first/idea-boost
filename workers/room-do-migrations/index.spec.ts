// RoomDO 内蔵 SQLite のマイグレーション集約（ROOM_DO_MIGRATIONS）の統合
// テスト。実際のマイグレーション定義一式を使い、DO 起動時に最新スキーマ
// まで収束できることを検証する。個々の migrateRoomStorage の振る舞い
// （未適用IDのみ適用・原子性・fail-closed）は ./apply.spec.ts を参照。
import { describe, expect, it } from "vitest";
import { findNote } from "../room/notes";
import { runInRoomDO } from "../test-helpers";
import {
  LEGACY_ROOM_DO_MIGRATION_IDS,
  migrateRoomStorage,
  ROOM_DO_MIGRATIONS,
} from "./index";
import { appliedMigrationIds, dropAllTables, tableNames } from "./test-helpers";

const USER_A = "11111111-1111-4111-8111-111111111111";

const NORMALIZE_PHASE_MIGRATION_ID = "20260715042808";
const VOTE_STICKERS_MIGRATION_ID = "20260909044704";
const EXPAND_IDEA_MAP_SIZE_LEVEL_MIGRATION_ID = "20260921140000";
const MEMBER_AVATAR_DUPLICATES_MIGRATION_ID = "20261104095400";

const ALL_MIGRATION_IDS = ROOM_DO_MIGRATIONS.map((m) => m.id);

const ALL_TABLES = [
  "advance_notice",
  "advance_notice_sharing_done",
  "advance_notice_votes_hold",
  "ai_card_requests",
  "ai_listeners",
  "ai_requests",
  "ai_seats",
  "auto_groupings",
  "board_branches",
  "board_features",
  "board_image_counter",
  "board_images",
  "board_mode",
  "board_shapes",
  "board_strokes",
  "completed_room",
  "continuation_board_positions",
  "continuation_prd_card",
  "data_retention",
  "decisions",
  "deleted_notes",
  "demo_room",
  "flow_steps",
  "free_investment_departed",
  "free_investment_eligible",
  "free_investment_entries",
  "free_investment_result",
  "free_presentation",
  "group_history_versions",
  "groups",
  "idea_map_settings",
  "legacy_note_drag_leases",
  "member_account_name_revisions",
  "member_avatar_assignments",
  "member_color_assignments",
  "member_display_names",
  "members",
  "near_note_searches",
  "note_appearances",
  "note_bulk_exclusions",
  "note_comments",
  "note_content_history",
  "note_content_receipts",
  "note_content_versions",
  "note_move_locks",
  "note_move_operations",
  "note_move_versions",
  "note_previous_votes",
  "note_share_operations",
  "note_style",
  "note_vote_stickers",
  "note_votes",
  "notes",
  "outcome_break_seen",
  "outcome_continuation",
  "outcome_follow_through",
  "outcome_graph_anchors",
  "outcome_graph_answer_edits",
  "outcome_graph_answers",
  "outcome_graph_cards",
  "outcome_graph_contexts",
  "outcome_graph_mockups",
  "outcome_prd_doc_updates",
  "outcome_prd_versions",
  "outcome_reflections",
  "pending_phase_transition",
  "perspective_questions",
  "phase_progress_ready",
  "phase_rollback_checkpoints",
  "progress_history",
  "progress_history_outbox",
  "recipe_consultations",
  "retained_outcome_participants",
  "room_continuation",
  "room_continuation_viewers",
  "room_creation_marker",
  "room_entry_lock",
  "room_idle_deadline",
  "room_owner",
  "room_participation_fences",
  "room_participation_receipts",
  "room_participation_reservations",
  "room_state",
  "runoff_candidates",
  "schema_migrations",
  "shared_outcome_identity",
  "shared_outcome_state",
  "sharing_state",
  "skipped_steps",
  "start_phase",
  "step_minutes",
  "stitch_prompt_drafts",
  "stitch_prompt_examples",
  "timer_state",
  "touch_screens",
  "used_note_drag_ids",
  "word_swaps",
  "writing_interviews",
];

describe("ROOM_DO_MIGRATIONS", () => {
  it.each([
    ["あ".repeat(80), "あ".repeat(15)],
    [`${"あ".repeat(14)}😀続き`, "あ".repeat(14)],
    ["😀".repeat(8), "😀".repeat(7)],
    ["短い名前", "短い名前"],
    ["あ".repeat(15), "あ".repeat(15)],
    [null, null],
  ])(
    "既存ルーム名 %s を上限内の先頭に短縮し他の情報を保つ",
    async (name, expected) => {
      await runInRoomDO(
        `mig-room-name-${crypto.randomUUID()}`,
        (_instance, state) => {
          dropAllTables(state.storage);
          const old = ROOM_DO_MIGRATIONS.filter(
            (m) => !m.sql.includes("truncate-room-name"),
          );
          migrateRoomStorage(state.storage, old, LEGACY_ROOM_DO_MIGRATION_IDS);
          state.storage.sql.exec(
            "INSERT INTO shared_outcome_identity(id,room_id,room_name,display_id,disbanded) VALUES(1,'room',?,'CODE',1)",
            name,
          );
          migrateRoomStorage(
            state.storage,
            ROOM_DO_MIGRATIONS,
            LEGACY_ROOM_DO_MIGRATION_IDS,
          );
          expect(
            state.storage.sql
              .exec("SELECT * FROM shared_outcome_identity")
              .one(),
          ).toEqual({
            id: 1,
            room_id: "room",
            room_name: expected,
            display_id: "CODE",
            disbanded: 1,
          });
        },
      );
    },
  );
  it("保存待ち予約がある既存ルームは工程を変えず予約だけを破棄する", async () => {
    await runInRoomDO("mig-discard-pending-transition", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter(({ id }) => id < "20261013151322"),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        "UPDATE room_state SET phase='phase1-step1',phase_revision=4 WHERE id=1",
      );
      state.storage.sql.exec(
        "INSERT INTO pending_phase_transition(id,transition_id,requested_by,action,expected_phase,expected_revision,force,deadline_at) VALUES(1,'legacy',?1,'next',?2,4,0,0)",
        USER_A,
        JSON.stringify({ kind: "step", phase: 1, step: 1 }),
      );
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      expect(
        state.storage.sql
          .exec("SELECT * FROM pending_phase_transition")
          .toArray(),
      ).toEqual([]);
      expect(
        state.storage.sql
          .exec("SELECT phase,phase_revision FROM room_state WHERE id=1")
          .one(),
      ).toMatchObject({ phase: "phase1-step1", phase_revision: 4 });
    });
  });
  it("最初の版で出たインタビューを、状態と本人を保ったまま新しい表へ写す（ADR 0056）", async () => {
    await runInRoomDO("mig-writing-interviews", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter(({ id }) => id < "20261210120000"),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      const rows = [
        [1, 1, USER_A, "ready", JSON.stringify(["a", "b", "c"]), 1],
        [2, 1, USER_A, "failed", null, 2],
        [3, 1, USER_A, "pending", null, 3],
      ] as const;
      for (const row of rows)
        state.storage.sql.exec(
          "INSERT INTO perspective_questions(phase, step, user_id, status, questions_json, created_at) VALUES(?, ?, ?, ?, ?, ?)",
          ...row,
        );
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      expect(
        state.storage.sql
          .exec(
            "SELECT phase, step, user_id, status, prompts_json, created_at FROM writing_interviews ORDER BY phase",
          )
          .toArray()
          .map((row) => Object.values(row)),
      ).toEqual(rows.map((row) => [...row]));
    });
  });
  it("既に自動保存を使ったルームも本文を保ったまま保存記録を更新する", async () => {
    await runInRoomDO("mig-existing-note-receipts", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter(({ id }) => id <= "20260927000101"),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        "INSERT INTO notes (id, author_id, content, x, y, created_at, updated_at) VALUES ('old-note', ?1, '既存の本文', 0, 0, '2026-09-27', '2026-09-27')",
        USER_A,
      );
      state.storage.sql.exec(
        "INSERT INTO note_content_receipts (operation_id, user_id, note_id, content, expected_content_revision, expected_phase_revision, content_revision, created_at) VALUES ('old-operation', ?1, 'old-note', '過去の本文', 0, 1, 1, '2026-09-27')",
        USER_A,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(
        state.storage.sql
          .exec("SELECT content FROM notes WHERE id = 'old-note'")
          .one().content,
      ).toBe("既存の本文");
      expect(
        state.storage.sql
          .exec("PRAGMA table_info(note_content_receipts)")
          .toArray(),
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "content_digest" }),
        ]),
      );
      expect(
        state.storage.sql.exec("SELECT * FROM note_content_receipts").toArray(),
      ).toEqual([]);
    });
  });

  it("既存付箋の文字サイズを14pxで補完し、範囲外の保存を拒否する", async () => {
    await runInRoomDO("mig-note-appearance", (_instance, state) => {
      dropAllTables(state.storage);
      const appearanceMigrationIndex = ROOM_DO_MIGRATIONS.findIndex(
        (migration) => migration.sql.includes("CREATE TABLE note_appearances"),
      );
      expect(appearanceMigrationIndex).toBeGreaterThanOrEqual(0);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.slice(0, appearanceMigrationIndex),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        `INSERT INTO notes (id, author_id, content, x, y, created_at, updated_at)
         VALUES ('note-old', ?1, '既存付箋', 0, 0, '2026-09-21T00:00:00.000Z', '2026-09-21T00:00:00.000Z')`,
        USER_A,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(findNote(state.storage.sql, "note-old")?.font_size).toBe(14);
      expect(() =>
        state.storage.sql.exec(
          "INSERT INTO note_appearances (note_id, font_size) VALUES ('note-old', 25)",
        ),
      ).toThrow();
      expect(() =>
        state.storage.sql.exec(
          "INSERT INTO note_appearances (note_id, font_size) VALUES ('note-old', 12.5)",
        ),
      ).toThrow();
    });
  });

  it("notes に一括候補外の由来 operation ID を永続化できる", async () => {
    await runInRoomDO("mig-bulk-exclusion-operation", (_instance, state) => {
      const columns = state.storage.sql
        .exec("PRAGMA table_info(note_bulk_exclusions)")
        .toArray();
      expect(columns).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "note_id",
            type: "TEXT",
            pk: 1,
          }),
          expect.objectContaining({
            name: "operation_id",
            type: "TEXT",
            notnull: 1,
          }),
        ]),
      );
    });
  });

  it("付箋は配置状態を持たず12列で保存し、座標変更のrevisionを維持する", async () => {
    await runInRoomDO("mig-note-coordinates", (_instance, state) => {
      const columns = state.storage.sql
        .exec("PRAGMA table_info(notes)")
        .toArray();
      expect(columns).toHaveLength(12);
      const now = new Date().toISOString();
      state.storage.sql.exec(
        `INSERT INTO notes
           (id, author_id, content, color, x, y, created_at, updated_at)
         VALUES ('map-note', ?1, '共有付箋', 'yellow', 25, 75, ?2, ?2)`,
        USER_A,
        now,
      );
      state.storage.sql.exec(
        "UPDATE notes SET x = 50, y = 50 WHERE id = 'map-note'",
      );
      expect(findNote(state.storage.sql, "map-note")?.position_revision).toBe(
        1,
      );
    });
  });

  it("timer_state は id=1 以外と状態に不整合な列を拒否する", async () => {
    await runInRoomDO("mig-timer-constraints", (_instance, state) => {
      expect(() =>
        state.storage.sql.exec(
          "INSERT INTO timer_state (id, status) VALUES (2, 'idle')",
        ),
      ).toThrow();
      expect(() =>
        state.storage.sql.exec(
          "UPDATE timer_state SET status = 'running' WHERE id = 1",
        ),
      ).toThrow();
    });
  });

  it("timer_state は id=1 の idle 状態で初期化される", async () => {
    await runInRoomDO("mig-timer-seed", (_instance, state) => {
      expect(
        state.storage.sql
          .exec(
            "SELECT id, status, ends_at, remaining_ms, duration_ms FROM timer_state",
          )
          .toArray(),
      ).toEqual([
        {
          id: 1,
          status: "idle",
          ends_at: null,
          remaining_ms: null,
          duration_ms: null,
        },
      ]);
    });
  });

  it("room_state は2軸マップのサイズ段階と初回設定状態を保存する", async () => {
    await runInRoomDO("mig-idea-map-size", (_instance, state) => {
      const columns = state.storage.sql
        .exec("PRAGMA table_info(room_state)")
        .toArray();
      expect(columns).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "idea_map_size_level",
            type: "INTEGER",
            notnull: 1,
            dflt_value: "0",
          }),
          expect.objectContaining({
            name: "idea_map_size_initialized",
            type: "INTEGER",
            notnull: 1,
            dflt_value: "0",
          }),
        ]),
      );
      expect(
        state.storage.sql
          .exec(
            "SELECT idea_map_size_level, idea_map_size_initialized FROM room_state WHERE id = 1",
          )
          .toArray(),
      ).toEqual([{ idea_map_size_level: 0, idea_map_size_initialized: 0 }]);
      expect(() =>
        state.storage.sql.exec(
          "UPDATE room_state SET idea_map_size_level = 15 WHERE id = 1",
        ),
      ).not.toThrow();
      expect(() =>
        state.storage.sql.exec(
          "UPDATE room_state SET idea_map_size_level = 16 WHERE id = 1",
        ),
      ).toThrow();
    });
  });

  it("2軸マップのサイズ上限を広げても既存ルームの状態を保持する", async () => {
    await runInRoomDO("mig-expand-idea-map-size-level", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter(
          ({ id }) => id < EXPAND_IDEA_MAP_SIZE_LEVEL_MIGRATION_ID,
        ),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        `UPDATE room_state
         SET phase = 'phase3-step2',
             next_note_stack_order = 42,
             idea_map_size_level = 8,
             idea_map_size_initialized = 1
         WHERE id = 1`,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(
        state.storage.sql
          .exec(
            `SELECT phase, next_note_stack_order, idea_map_size_level,
                    idea_map_size_initialized
             FROM room_state WHERE id = 1`,
          )
          .one(),
      ).toEqual({
        phase: "phase3-step2",
        next_note_stack_order: 42,
        idea_map_size_level: 8,
        idea_map_size_initialized: 1,
      });
    });
  });

  it("空のストレージに全マイグレーションを適用し、適用済みIDを記録する", async () => {
    await runInRoomDO("mig-fresh", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      expect(tableNames(state.storage)).toEqual(ALL_TABLES);
      expect(appliedMigrationIds(state.storage)).toEqual(ALL_MIGRATION_IDS);
    });
  });

  it("used_note_drag_ids は user_id + drag_id をルーム内で一意に記録する", async () => {
    await runInRoomDO("mig-used-note-drag-ids", (_instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO used_note_drag_ids (user_id, drag_id) VALUES (?1, ?2)",
        USER_A,
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      );
      expect(() =>
        state.storage.sql.exec(
          "INSERT INTO used_note_drag_ids (user_id, drag_id) VALUES (?1, ?2)",
          USER_A,
          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        ),
      ).toThrow();
      expect(
        state.storage.sql
          .exec(
            "SELECT user_id, drag_id FROM used_note_drag_ids WHERE user_id = ?1",
            USER_A,
          )
          .toArray(),
      ).toEqual([
        {
          user_id: USER_A,
          drag_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        },
      ]);
    });
  });

  it("再実行しても失敗せず、適用記録も変わらない（冪等）", async () => {
    await runInRoomDO("mig-idempotent", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      expect(appliedMigrationIds(state.storage)).toEqual(ALL_MIGRATION_IDS);
    });
  });

  it("集約済みの旧票を個別シールへ展開し、二重集計を残さない", async () => {
    await runInRoomDO("mig-vote-stickers", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter(({ id }) => id < VOTE_STICKERS_MIGRATION_ID),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        `INSERT INTO note_votes (note_id, user_id, kind, created_at, vote_count)
         VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ?1, 'objective', ?2, 3)`,
        USER_A,
        "2026-09-09T00:00:00.000Z",
      );
      state.storage.sql.exec(
        `INSERT INTO note_votes (note_id, user_id, kind, created_at, vote_count)
         VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ?1, 'subjective', ?2, 0)`,
        USER_A,
        "2026-09-09T00:00:00.000Z",
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      const stickers = state.storage.sql
        .exec(
          "SELECT kind, x, y FROM note_vote_stickers WHERE note_id = ?1 ORDER BY x",
          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        )
        .toArray();
      expect(stickers).toHaveLength(3);
      expect(stickers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: "objective", y: 0.16 }),
        ]),
      );
      expect(
        state.storage.sql
          .exec(
            "SELECT id FROM note_vote_stickers WHERE note_id = ?1",
            "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          )
          .toArray(),
      ).toEqual([]);
      expect(
        state.storage.sql.exec("SELECT COUNT(*) AS count FROM note_votes").one()
          .count,
      ).toBe(0);
    });
  });

  it("版管理導入以前のストレージ（テーブルあり・版記録なし）をデータを保ったまま吸収する", async () => {
    await runInRoomDO("mig-legacy", (_instance, state) => {
      dropAllTables(state.storage);
      // 版管理導入前の constructor が作っていたスキーマを再現する。
      state.storage.sql.exec(
        `CREATE TABLE members (
           user_id TEXT PRIMARY KEY,
           joined_at TEXT NOT NULL DEFAULT (datetime('now'))
         );
         CREATE TABLE notes (
           id TEXT PRIMARY KEY,
           author_id TEXT NOT NULL,
           content TEXT NOT NULL DEFAULT '',
           x REAL NOT NULL,
           y REAL NOT NULL,
           created_at TEXT NOT NULL,
           updated_at TEXT NOT NULL
         );
         CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
      );
      state.storage.sql.exec(
        "INSERT INTO members (user_id) VALUES (?1)",
        USER_A,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(appliedMigrationIds(state.storage)).toEqual(ALL_MIGRATION_IDS);
      // 既存データは破壊されない。
      const members = state.storage.sql
        .exec("SELECT user_id FROM members")
        .toArray();
      expect(members).toEqual([{ user_id: USER_A }]);
      // 旧 meta テーブル（招待コードの複製）は掃除される。
      expect(tableNames(state.storage)).not.toContain("meta");
      expect(tableNames(state.storage)).toContain("note_votes");
    });
  });

  it("v1 → 最新: members.name と room_state / room_owner が追加され、既存行は保持される", async () => {
    await runInRoomDO("mig-v2-alter", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.slice(0, 1),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      // v1 時点でメンバーを追加（name カラムがまだ無い）
      state.storage.sql.exec(
        "INSERT INTO members (user_id) VALUES (?1)",
        USER_A,
      );
      expect(
        state.storage.sql.exec("SELECT user_id FROM members").toArray(),
      ).toEqual([{ user_id: USER_A }]);

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      // v4/v6 適用後もメンバー行が残り、name は空文字、color は yellow
      const rows = state.storage.sql
        .exec("SELECT user_id, name, color FROM members")
        .toArray();
      expect(rows).toEqual([{ user_id: USER_A, name: "", color: "yellow" }]);
      expect(
        state.storage.sql
          .exec("SELECT user_id, color FROM member_color_assignments")
          .toArray(),
      ).toEqual([{ user_id: USER_A, color: "yellow" }]);

      // room_state の旧既定 phase1 は正規化 migration で phase1-step1 になる
      // （新規ルームは initializeNewRoom で lobby へ）
      const stateRows = state.storage.sql
        .exec("SELECT phase FROM room_state")
        .toArray();
      expect(stateRows).toEqual([{ phase: "phase1-step1" }]);

      expect(tableNames(state.storage)).toContain("room_owner");
      expect(tableNames(state.storage)).toContain("note_votes");
    });
  });

  // 旧4フェーズ制（書く/共有/投票/集計）は現在のフェーズ1の5ステップ制へ
  // 再編された（グループ化 = step 3 が新設）。旧値を decode 時に読み替える
  // のではなく、保存形式そのものをここで一度に正規化する。
  it.each([
    ["writing", "phase1-step1"],
    ["phase1", "phase1-step1"],
    ["phase2", "phase1-step2"],
    ["phase3", "phase1-step4"],
    ["phase4", "phase1-step5"],
    ["lobby", "lobby"],
    ["phase2-step3", "phase2-step3"],
  ])("旧フラット形式の phase=%s を %s へ正規化する", async (raw, expected) => {
    await runInRoomDO(`mig-phase-normalize-${raw}`, (_instance, state) => {
      dropAllTables(state.storage);
      const normalizeIndex = ROOM_DO_MIGRATIONS.findIndex(
        (m) => m.id === NORMALIZE_PHASE_MIGRATION_ID,
      );
      expect(normalizeIndex).toBeGreaterThanOrEqual(0);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.slice(0, normalizeIndex),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        "UPDATE room_state SET phase = ?1 WHERE id = 1",
        raw,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(
        state.storage.sql.exec("SELECT phase FROM room_state").toArray(),
      ).toEqual([{ phase: expected }]);
    });
  });

  it("v4 → 最新: 既存の付箋は shared として可視性を持つ", async () => {
    await runInRoomDO("mig-note-visibility", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.slice(0, 4),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        `INSERT INTO notes (id, author_id, content, x, y, created_at, updated_at)
         VALUES ('note-1', ?1, '既存付箋', 0, 0, '2026-07-10T00:00:00.000Z', '2026-07-10T00:00:00.000Z')`,
        USER_A,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(
        state.storage.sql.exec("SELECT visibility FROM notes").toArray(),
      ).toEqual([{ visibility: "shared" }]);
    });
  });

  it("既存付箋へ作成日時とID順の決定的で一意な stack_order を付ける", async () => {
    await runInRoomDO("mig-note-stack-order", (_instance, state) => {
      dropAllTables(state.storage);
      const stackOrderMigrationIndex = ROOM_DO_MIGRATIONS.findIndex(
        (migration) => migration.sql.includes("stack_order"),
      );
      expect(stackOrderMigrationIndex).toBeGreaterThanOrEqual(0);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.slice(0, stackOrderMigrationIndex),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        `INSERT INTO notes (id, author_id, content, x, y, created_at, updated_at)
         VALUES
           ('note-c', ?1, '3番目', 0, 0, '2026-07-10T00:00:01.000Z', '2026-07-10T00:00:01.000Z'),
           ('note-b', ?1, '2番目', 0, 0, '2026-07-10T00:00:00.000Z', '2026-07-10T00:00:00.000Z'),
           ('note-a', ?1, '1番目', 0, 0, '2026-07-10T00:00:00.000Z', '2026-07-10T00:00:00.000Z')`,
        USER_A,
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(
        state.storage.sql
          .exec("SELECT id, stack_order FROM notes ORDER BY stack_order")
          .toArray(),
      ).toEqual([
        { id: "note-a", stack_order: 0 },
        { id: "note-b", stack_order: 1 },
        { id: "note-c", stack_order: 2 },
      ]);
      expect(
        state.storage.sql
          .exec("SELECT next_note_stack_order FROM room_state WHERE id = 1")
          .one(),
      ).toEqual({ next_note_stack_order: 3 });
    });
  });
});

describe("RoomDO constructor の配線", () => {
  it("新規 DO は起動時に最新版までマイグレーションされている", async () => {
    await runInRoomDO("mig-wired", (_instance, state) => {
      expect(appliedMigrationIds(state.storage)).toEqual(ALL_MIGRATION_IDS);
      expect(tableNames(state.storage)).toEqual(ALL_TABLES);
    });
  });
});

it("既存の顔割当を保ったまま、同じ顔の重複を保存できる", async () => {
  await runInRoomDO(
    `avatar-duplicates-${crypto.randomUUID()}`,
    (_room, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter(
          (m) => m.id < MEMBER_AVATAR_DUPLICATES_MIGRATION_ID,
        ),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      state.storage.sql.exec(
        "INSERT INTO member_avatar_assignments(user_id,avatar_id) VALUES('user-a','face-01'),('user-b','face-02')",
      );

      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );

      expect(
        state.storage.sql
          .exec("SELECT * FROM member_avatar_assignments ORDER BY user_id")
          .toArray(),
      ).toEqual([
        { user_id: "user-a", avatar_id: "face-01" },
        { user_id: "user-b", avatar_id: "face-02" },
      ]);
      expect(() =>
        state.storage.sql.exec(
          "INSERT INTO member_avatar_assignments(user_id,avatar_id) VALUES('user-c','face-02')",
        ),
      ).not.toThrow();
      expect(() =>
        state.storage.sql.exec(
          "INSERT INTO member_avatar_assignments(user_id,avatar_id) VALUES('user-d','face-21')",
        ),
      ).toThrow();
    },
  );
});

it("既存ルームの退出者を含む20人に一意な顔を割り当て、再移行でも保つ", async () => {
  await runInRoomDO(
    `avatar-migration-${crypto.randomUUID()}`,
    (_room, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS.filter((m) => m.id < "20261029052422"),
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      const colors = [
        "yellow",
        "green",
        "blue",
        "pink",
        "orange",
        "purple",
        "red",
        "lime",
        "teal",
        "cyan",
        "indigo",
        "violet",
        "fuchsia",
        "rose",
        "amber",
        "emerald",
        "sky",
        "slate",
        "stone",
        "zinc",
      ];
      colors.forEach((color, index) => {
        state.storage.sql.exec(
          "INSERT INTO member_color_assignments(user_id,color) VALUES(?,?)",
          `user-${index}`,
          color,
        );
      });
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      const rows = state.storage.sql
        .exec("SELECT * FROM member_avatar_assignments ORDER BY user_id")
        .toArray();
      expect(rows).toHaveLength(20);
      expect(new Set(rows.map((r) => r.avatar_id)).size).toBe(20);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      expect(
        state.storage.sql
          .exec("SELECT * FROM member_avatar_assignments ORDER BY user_id")
          .toArray(),
      ).toEqual(rows);
    },
  );
});
