import {
  PRD_SECTION_KEYS,
  PRD_SECTION_VERSIONS_MAX,
  type PrdAuthor,
  PrdAuthorSchema,
  type PrdResponse,
  type PrdSection,
  type PrdUpdate,
} from "../../contracts/outcome-prd";
import type { CompletedRoomStorage } from "./completed-rooms";

export const PRD_CONFLICT_ERROR =
  "ほかの人が先にこの節を保存しました。最新の内容を読み込みました。";
/** 人が続けて直した分を 1 つの版にまとめる間隔。 */
const PERSON_EDIT_WINDOW_MS = 10 * 60 * 1000;

type Row = {
  section: string;
  revision: number;
  body: string;
  author: string;
  created_at: number;
};

export type PrdUpdateResult =
  | { kind: "saved"; value: PrdResponse }
  | { kind: "conflict"; latest: PrdResponse };

/**
 * 完了ルームの PRD の下書き。RoomDO の SQLite だけに置き、D1 へは写さない。
 * 節ごとに版を足していき、前の版は消さない。成果の期限で CompletedRoomStorage.expire が表ごと消す。
 */
export class OutcomePrdStorage {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly completed: Pick<CompletedRoomStorage, "viewer">,
  ) {}
  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }
  private respond(
    viewer: NonNullable<ReturnType<CompletedRoomStorage["viewer"]>>,
  ): PrdResponse {
    const rows = this.sql
      .exec<Row>(
        "SELECT section,revision,body,author,created_at FROM outcome_prd_versions v WHERE revision=(SELECT MAX(revision) FROM outcome_prd_versions WHERE section=v.section)",
      )
      .toArray();
    const content = (phase: number) =>
      viewer.decisions.find((decision) => decision.phase === phase)?.content ??
      "";
    return {
      expiresAt: viewer.expiresAt,
      source: { issue: content(1), question: content(2), idea: content(3) },
      sections: PRD_SECTION_KEYS.map((key): PrdSection => {
        const row = rows.find((candidate) => candidate.section === key);
        const author = PrdAuthorSchema.safeParse(row?.author);
        return row
          ? {
              key,
              body: row.body,
              revision: row.revision,
              updatedAt: row.created_at,
              author: author.success ? author.data : null,
            }
          : { key, body: "", revision: 0, updatedAt: null, author: null };
      }),
    };
  }
  get(userId: string): PrdResponse | null {
    const viewer = this.completed.viewer(userId);
    return viewer ? this.respond(viewer) : null;
  }
  /**
   * 1 つの節を書く。節の版が違えば何も書かず conflict と最新を返す。今と同じ本文なら版を進めない。
   * 書くたびに版の行を足し、前の版は消さない。ただし次の 2 つは最新の版の行に重ねる。
   * - 人が 10 分以内に続けて直した（AI が書いた版には重ねない）
   * - 版の数が上限に達した（上限で誰も書けなくなるのを防ぐ）
   * 閲覧者でなければ null。
   */
  update(
    userId: string,
    update: PrdUpdate,
    author: PrdAuthor,
  ): PrdUpdateResult | null {
    const viewer = this.completed.viewer(userId);
    if (!viewer) return null;
    const current = this.respond(viewer);
    const section = current.sections.find(
      (item) => item.key === update.section,
    );
    if (!section || section.revision !== update.revision)
      return { kind: "conflict", latest: current };
    if (section.revision > 0 && section.body === update.body)
      return { kind: "saved", value: current };
    this.write(section, update.body, author);
    return { kind: "saved", value: this.respond(viewer) };
  }
  /** 各節の最新の本文。まだ書いていない節は空。 */
  bodies(): Map<string, string> {
    return new Map(
      this.sql
        .exec<Pick<Row, "section" | "body">>(
          "SELECT section,body FROM outcome_prd_versions v WHERE revision=(SELECT MAX(revision) FROM outcome_prd_versions WHERE section=v.section)",
        )
        .toArray()
        .map((row) => [row.section, row.body]),
    );
  }
  /**
   * 同時編集の文書で打たれた本文を、版の確認なしに節の版へ写す。閲覧者の確認は呼び出し側で済ませる。
   * 最新と同じ本文なら何もしない。
   */
  record(key: PrdSection["key"], body: string, author: PrdAuthor): void {
    const rows = this.sql
      .exec<Row>(
        "SELECT section,revision,body,author,created_at FROM outcome_prd_versions WHERE section=? ORDER BY revision DESC LIMIT 1",
        key,
      )
      .toArray();
    const row = rows[0];
    if (row ? row.body === body : body === "") return;
    const parsed = PrdAuthorSchema.safeParse(row?.author);
    this.write(
      row
        ? {
            key,
            body: row.body,
            revision: row.revision,
            updatedAt: row.created_at,
            author: parsed.success ? parsed.data : null,
          }
        : { key, body: "", revision: 0, updatedAt: null, author: null },
      body,
      author,
    );
  }
  private write(section: PrdSection, body: string, author: PrdAuthor): void {
    const now = Date.now();
    const count =
      this.sql
        .exec<{ count: number }>(
          "SELECT COUNT(*) AS count FROM outcome_prd_versions WHERE section=?",
          section.key,
        )
        .toArray()[0]?.count ?? 0;
    const continuing =
      author === "person" &&
      section.author === "person" &&
      section.updatedAt !== null &&
      now - section.updatedAt < PERSON_EDIT_WINDOW_MS;
    if (
      section.revision > 0 &&
      (continuing || count >= PRD_SECTION_VERSIONS_MAX)
    )
      this.sql.exec(
        "UPDATE outcome_prd_versions SET revision=?,body=?,author=?,created_at=? WHERE section=? AND revision=?",
        section.revision + 1,
        body,
        author,
        now,
        section.key,
        section.revision,
      );
    else
      this.sql.exec(
        "INSERT INTO outcome_prd_versions(section,revision,body,author,created_at) VALUES(?,?,?,?,?)",
        section.key,
        section.revision + 1,
        body,
        author,
        now,
      );
  }
}
