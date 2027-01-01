// 新しいルームだけが通る「出来上がりの形から作る」道（ROOM_DO_BASELINE）が、
// migration を順に流す道と同じ形・同じ初期の行・同じ適用記録になることを確かめる。
// 崩れると、ルームができた時期によって表の形が分かれ、次の migration が片方だけで失敗する。
import { describe, expect, it } from "vitest";
import { runInRoomDO } from "../test-helpers";
import { migrateRoomStorage } from "./apply";
import {
  LEGACY_ROOM_DO_MIGRATION_IDS,
  ROOM_DO_BASELINE,
  ROOM_DO_MIGRATIONS,
} from "./index";
import { appliedMigrationIds, dropAllTables, tableNames } from "./test-helpers";

// 表・索引・トリガーの定義の文と、全部の表の行。トリガーは作った順に動くので、順番も比べる。
function dump(storage: DurableObjectStorage) {
  const objects = storage.sql
    .exec(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY rowid",
    )
    .toArray();
  return {
    objects: objects.toSorted((a, b) =>
      String(a.name).localeCompare(String(b.name)),
    ),
    triggers: objects.filter(({ type }) => type === "trigger"),
    rows: Object.fromEntries(
      tableNames(storage).map((name) => [
        name,
        storage.sql
          .exec(
            name === "schema_migrations"
              ? "SELECT id FROM schema_migrations ORDER BY id"
              : `SELECT * FROM "${name}"`,
          )
          .toArray(),
      ]),
    ),
  };
}

describe("ROOM_DO_BASELINE", () => {
  it("まだ何も無いルームを作ると、migration を順に流したルームと表・索引・トリガー・初期の行・適用記録がすべて同じになる", async () => {
    await runInRoomDO("baseline-same-shape", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
      );
      const stepByStep = dump(state.storage);

      dropAllTables(state.storage);
      migrateRoomStorage(
        state.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
        // どちらの道を通ったかを見分ける表を足し、比べる前に消す。
        {
          ...ROOM_DO_BASELINE,
          sql: `${ROOM_DO_BASELINE.sql}CREATE TABLE from_baseline (id INTEGER);`,
        },
      );
      expect(tableNames(state.storage)).toContain("from_baseline");
      state.storage.sql.exec("DROP TABLE from_baseline");

      expect(stepByStep.objects.length).toBeGreaterThan(100);
      expect(dump(state.storage)).toEqual(stepByStep);
    });
  });
});

const A = {
  id: "20260101000001",
  sql: "CREATE TABLE t_a (id INTEGER PRIMARY KEY)",
};
const B = {
  id: "20260101000002",
  sql: "CREATE TABLE t_b (id INTEGER PRIMARY KEY)",
};
// 通った道が見分けられるように、順に流す道では生えない表を入れておく。
const BASELINE = {
  ids: [A.id, B.id],
  sql: `CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO schema_migrations (id) VALUES ('${A.id}'), ('${B.id}');
    ${A.sql};${B.sql};CREATE TABLE from_baseline (id INTEGER);`,
};

describe("出来上がりの形を使う条件", () => {
  it("まだ何も無いルームは出来上がりの形から作り、次に起きたときは何も流さない", async () => {
    await runInRoomDO("baseline-fresh", (_instance, state) => {
      dropAllTables(state.storage);
      for (let wake = 0; wake < 2; wake++)
        migrateRoomStorage(state.storage, [A, B], [], BASELINE);
      expect(tableNames(state.storage)).toContain("from_baseline");
      expect(appliedMigrationIds(state.storage)).toEqual([A.id, B.id]);
    });
  });

  it("途中まで適用済みのルームは中身を保ち、足りない migration だけを流す", async () => {
    await runInRoomDO("baseline-existing", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(state.storage, [A], []);
      state.storage.sql.exec("INSERT INTO t_a (id) VALUES (7)");
      migrateRoomStorage(state.storage, [A, B], [], BASELINE);
      expect(tableNames(state.storage)).not.toContain("from_baseline");
      expect(state.storage.sql.exec("SELECT id FROM t_a").toArray()).toEqual([
        { id: 7 },
      ]);
      expect(appliedMigrationIds(state.storage)).toEqual([A.id, B.id]);
    });
  });

  it("適用記録の無い古いルームは、表が 1 つでもあれば順に流す", async () => {
    await runInRoomDO("baseline-unversioned", (_instance, state) => {
      dropAllTables(state.storage);
      state.storage.sql.exec("CREATE TABLE members (user_id TEXT)");
      migrateRoomStorage(state.storage, [A, B], [], BASELINE);
      expect(tableNames(state.storage)).not.toContain("from_baseline");
      expect(tableNames(state.storage)).toContain("members");
      expect(appliedMigrationIds(state.storage)).toEqual([A.id, B.id]);
    });
  });

  it("流す migration と出来上がりの形の版が違えば、順に流す", async () => {
    await runInRoomDO("baseline-mismatch", (_instance, state) => {
      dropAllTables(state.storage);
      migrateRoomStorage(state.storage, [A], [], BASELINE);
      expect(tableNames(state.storage)).not.toContain("from_baseline");
      expect(appliedMigrationIds(state.storage)).toEqual([A.id]);
    });
  });
});
