// workers/room-do-migrations/*.sql から index.ts を生成するスクリプトの
// ロジック部分のテスト。実ファイルシステムには依存させず、ファイル名の
// パース・並び替え・重複検出・出力レンダリングをそれぞれ検証する。
import { describe, expect, it } from "vitest";
import {
  buildBaselineSql,
  collectMigrations,
  parseMigrationFileName,
  renderIndexFile,
  sortAndValidate,
} from "./generate-room-do-migrations.mjs";

describe("parseMigrationFileName", () => {
  it("YYYYMMDDHHmmss-slug.sql を timestamp と slug に分解する", () => {
    expect(parseMigrationFileName("20260709094433-note-votes.sql")).toEqual({
      timestamp: "20260709094433",
      slug: "note-votes",
    });
  });

  it("14桁のタイムスタンプで始まらないファイル名には null を返す", () => {
    expect(parseMigrationFileName("note-votes.sql")).toBeNull();
    expect(parseMigrationFileName("2026-note-votes.sql")).toBeNull();
  });

  it(".sql 以外の拡張子には null を返す", () => {
    expect(parseMigrationFileName("20260709094433-note-votes.ts")).toBeNull();
  });
});

describe("sortAndValidate", () => {
  it("timestamp 昇順に並べ替える", () => {
    const entries = [
      { timestamp: "20260709094434", file: "b.sql" },
      { timestamp: "20260708092459", file: "a.sql" },
      { timestamp: "20260709094433", file: "c.sql" },
    ];
    expect(sortAndValidate(entries).map((e) => e.file)).toEqual([
      "a.sql",
      "c.sql",
      "b.sql",
    ]);
  });

  it("timestamp が重複していると、両方のファイル名を含むエラーを投げる", () => {
    const entries = [
      { timestamp: "20260709094433", file: "a.sql" },
      { timestamp: "20260709094433", file: "b.sql" },
    ];
    expect(() => sortAndValidate(entries)).toThrow(/a\.sql/);
    expect(() => sortAndValidate(entries)).toThrow(/b\.sql/);
  });

  it("空配列には空配列を返す", () => {
    expect(sortAndValidate([])).toEqual([]);
  });
});

describe("collectMigrations", () => {
  it("ディレクトリ内の *.sql だけを timestamp 順に読み取る（他拡張子は無視）", () => {
    const files = ["20260709094434-b.sql", "readme.md", "20260708092459-a.sql"];
    const contents: Record<string, string> = {
      "20260709094434-b.sql": "SQL_B",
      "20260708092459-a.sql": "SQL_A",
    };
    const result = collectMigrations({
      readdirSync: () => files,
      readFileSync: (path: string) => contents[path.split("/").pop() as string],
    });

    expect(result.map((m) => ({ file: m.file, sql: m.sql }))).toEqual([
      { file: "20260708092459-a.sql", sql: "SQL_A" },
      { file: "20260709094434-b.sql", sql: "SQL_B" },
    ]);
  });

  it("命名規約に合わないファイルがあると、ファイル名を含むエラーを投げる", () => {
    const result = () =>
      collectMigrations({
        readdirSync: () => ["not-a-migration.sql"],
        readFileSync: () => "",
      });
    expect(result).toThrow(/not-a-migration\.sql/);
  });

  it("SQL が空（コメントのみ）のファイルがあると、ファイル名を含むエラーを投げる", () => {
    // workerd の sql.exec はコメントのみの SQL を実行できず不親切なエラーに
    // なるため、生成段階で「書き忘れ」として分かる形で検出する
    // （new:room-do-migration が作るスタブの書き忘れ対策）。
    const result = () =>
      collectMigrations({
        readdirSync: () => ["20260101000000-todo.sql"],
        readFileSync: () =>
          "-- TODO: このマイグレーションの意図と SQL を書く。\n/* まだ */\n",
      });
    expect(result).toThrow(/20260101000000-todo\.sql/);
  });
});

describe("renderIndexFile", () => {
  it("timestamp 順の {id, sql} 配列と migrateRoomStorage の re-export を含む TypeScript を生成する", () => {
    const output = renderIndexFile([
      {
        timestamp: "20260708092459",
        file: "20260708092459-initial-schema.sql",
        sql: "CREATE TABLE a (id TEXT);",
      },
      {
        timestamp: "20260709094433",
        file: "20260709094433-note-votes.sql",
        sql: "CREATE TABLE b (id TEXT);",
      },
    ]);

    expect(output).toContain(
      "export const ROOM_DO_MIGRATIONS: readonly RoomDoMigration[] = [",
    );
    expect(output).toContain(
      'export { LEGACY_ROOM_DO_MIGRATION_IDS, migrateRoomStorage } from "./apply";',
    );
    // 適用済み管理に使うIDとして、ファイル名の timestamp が埋め込まれること。
    expect(output).toContain('id: "20260708092459"');
    expect(output).toContain('id: "20260709094433"');
    expect(output).toContain("`CREATE TABLE a (id TEXT);`");
    expect(output).toContain("`CREATE TABLE b (id TEXT);`");
    // a (initial-schema) が b (note-votes) より前に来ること。
    expect(output.indexOf("CREATE TABLE a")).toBeLessThan(
      output.indexOf("CREATE TABLE b"),
    );
  });

  it("SQL 内のバッククォートと ${ をエスケープする", () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: エスケープ処理そのものを検証するため、意図的に ${ を含む通常の文字列を使う
    const sql = "SELECT '`weird`' , '${not_a_template}';";
    const output = renderIndexFile([
      { timestamp: "20260708092459", file: "20260708092459-tricky.sql", sql },
    ]);
    expect(output).toContain("\\`weird\\`");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 生成後の文字列にエスケープ済み ${ が含まれることを確認する
    const expected = "\\${not_a_template}";
    expect(output).toContain(expected);
  });

  it("自動生成・コミット不要である旨のヘッダーコメントを含む", () => {
    const output = renderIndexFile([]);
    expect(output).toContain("自動生成");
    // gitignore 済みの生成物であり、コミット対象ではないことを明示する。
    expect(output).toContain("コミットされません");
    // 凍結の境界は「マージ済みか」。未マージの自分の .sql は編集してよい。
    expect(output).toContain("マージ済みの .sql は変更・削除せず");
    expect(output).toContain("未マージ");
  });
});

describe("buildBaselineSql", () => {
  it("書き換えた後の表と残った行だけを、行 → 索引・トリガーの順に写す", () => {
    const sql = buildBaselineSql([
      {
        timestamp: "20260101000001",
        sql: "CREATE TABLE old (id INTEGER); INSERT INTO old VALUES (1);",
      },
      {
        timestamp: "20260101000002",
        sql: `CREATE TABLE t (id INTEGER, note TEXT); INSERT INTO t VALUES (1, 'it''s');
          CREATE INDEX t_id ON t (id); DROP TABLE old;`,
      },
    ]);
    expect(sql).not.toContain("old");
    expect(sql).toContain("('20260101000001'),('20260101000002')");
    expect(sql).toContain(`VALUES (1,'it''s');`);
    expect(sql.indexOf("CREATE INDEX t_id")).toBeGreaterThan(
      sql.indexOf("INSERT INTO"),
    );
  });

  it("自動採番の表に初期の行を入れる migration は、写せないと知らせて止まる", () => {
    expect(() =>
      buildBaselineSql([
        {
          timestamp: "20260101000001",
          sql: "CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, v INTEGER); INSERT INTO t (v) VALUES (1);",
        },
      ]),
    ).toThrow(/AUTOINCREMENT/);
  });
});
