import {
  EMPTY_FOLLOW_THROUGH_PLAN,
  FOLLOW_THROUGH_SECTION_KEYS,
  FollowThroughPlanSchema,
  type FollowThroughResponse,
  type FollowThroughUpdate,
  readFollowThroughPlan,
} from "../../contracts/outcome-follow-through";
import type { CompletedRoomStorage } from "./completed-rooms";

export const FOLLOW_THROUGH_CONFLICT_ERROR =
  "ほかの参加者が先に保存しました。最新の内容を読み込みました。";

/** 版が古い更新。最新を持たせ、呼び出し側で 409 にする。 */
export class FollowThroughConflict extends Error {
  constructor(readonly latest: FollowThroughResponse) {
    super(FOLLOW_THROUGH_CONFLICT_ERROR);
  }
}

type Row = { revision: number; plan_json: string; updated_at: number };

/**
 * 完了ルームの閲覧者が書き足す「次の一歩」。RoomDO の SQLite だけに置き、D1 へは写さない。
 * 成果の期限で CompletedRoomStorage.expire が表ごと消す。
 */
export class OutcomeFollowThroughStorage {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly completed: Pick<CompletedRoomStorage, "viewer">,
  ) {}
  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }
  private read(): Row | null {
    return (
      this.sql
        .exec<Row>(
          "SELECT revision,plan_json,updated_at FROM outcome_follow_through WHERE id=1",
        )
        .toArray()[0] ?? null
    );
  }
  private respond(
    viewer: NonNullable<ReturnType<CompletedRoomStorage["viewer"]>>,
  ): FollowThroughResponse {
    const row = this.read();

    const content = (phase: number) =>
      viewer.decisions.find((decision) => decision.phase === phase)?.content ??
      "";
    return {
      expiresAt: viewer.expiresAt,
      revision: row?.revision ?? 0,
      updatedAt: row?.updated_at ?? null,
      plan: row
        ? readFollowThroughPlan(JSON.parse(row.plan_json))
        : EMPTY_FOLLOW_THROUGH_PLAN,
      source: { issue: content(1), question: content(2), idea: content(3) },
    };
  }
  get(userId: string): FollowThroughResponse | null {
    const viewer = this.completed.viewer(userId);
    return viewer ? this.respond(viewer) : null;
  }
  /** 区画だけを差し替える。版が違えば何も書かず FollowThroughConflict を投げる。 */
  update(
    userId: string,
    update: FollowThroughUpdate,
  ): FollowThroughResponse | null {
    const viewer = this.completed.viewer(userId);
    if (!viewer) return null;
    const current = this.respond(viewer);
    if (current.revision !== update.revision)
      throw new FollowThroughConflict(current);
    const plan = FollowThroughPlanSchema.parse({
      ...current.plan,
      [FOLLOW_THROUGH_SECTION_KEYS[update.section]]: update.value,
    });
    this.sql.exec(
      "INSERT INTO outcome_follow_through(id,revision,plan_json,updated_at) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,plan_json=excluded.plan_json,updated_at=excluded.updated_at",
      current.revision + 1,
      JSON.stringify(plan),
      Date.now(),
    );
    return this.respond(viewer);
  }
}
