// 本人が参加しているかもしれないルームの索引。在籍の真実は RoomDO が持ち、ここは候補だけを持つ。
// 解除の知らせでは消さず、参加の操作のときに RoomDO へ照合し直す。
import type { ParticipationSource } from "../../contracts/room-participation";
import type { RoomRecord } from "../lib/db";
import type { RoomDO } from "../room/room-do";

const ROOMS = "participation-index";
const READY = "participation-index-ready";
const CURSOR = "participation-index-cursor";

/**
 * 参加の索引（#652）が本番に入った後の日時（D1 の created_at と同じ UTC 表記）。
 * 本番への反映は 2026-10-15 08:58Z。それ以降の在籍はすべて AccountDO を通って索引に載る。
 */
const PARTICIPATION_INDEX_STARTED_AT = "2026-10-16 00:00:00";

export class ParticipationIndex {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env,
    private readonly room: (roomId: string) => DurableObjectStub<RoomDO>,
  ) {}

  /** 候補のルーム。在籍しているとは限らない。 */
  async rooms(): Promise<RoomRecord[]> {
    return (await this.ctx.storage.get<RoomRecord[]>(ROOMS)) ?? [];
  }

  /** 初回の照合を済ませる。照合できなければ false。 */
  async ensure(userId: string): Promise<boolean> {
    try {
      if (await this.ctx.storage.get<boolean>(READY)) return true;
      // 索引より後に作られた利用者には旧在籍がない。全ルームの照会は時間がかかり、
      // 新しい利用者の最初の作成・参加を打ち切らせるため行わない。
      const user = await this.env.DB.prepare(
        "SELECT created_at FROM users WHERE id=?",
      )
        .bind(userId)
        .first<{ created_at: string }>();
      if (user && user.created_at >= PARTICIPATION_INDEX_STARTED_AT) {
        await this.ctx.storage.put(READY, true);
        return true;
      }
      // 初回だけ旧在籍を走査する。外部RPCをゲートの外で行い、ページの進捗を保存する。
      // 索引より後のルームへの在籍は必ず索引に載るため、それより前のルームだけを照会する。
      while (!(await this.ctx.storage.get<boolean>(READY))) {
        const cursor = (await this.ctx.storage.get<string>(CURSOR)) ?? "";
        const rows = await this.env.DB.prepare(
          "SELECT id,invite_code,host_id FROM rooms WHERE creation_visibility IN ('published','legacy') AND created_at<? AND id>? ORDER BY id LIMIT 16",
        )
          .bind(PARTICIPATION_INDEX_STARTED_AT, cursor)
          .all<{ id: string; invite_code: string; host_id: string }>();
        const found = await Promise.all(
          rows.results.map(async (row) => {
            const source = await this.room(row.id).participationPreview(
              userId,
              row.id,
              row.invite_code,
              row.host_id,
            );
            return source
              ? {
                  roomId: row.id,
                  inviteCode: row.invite_code,
                  hostId: row.host_id,
                }
              : null;
          }),
        );
        await this.ctx.blockConcurrencyWhile(async () => {
          // 同時の初回照合が先に進んだページを上書きしない。
          if (await this.ctx.storage.get<boolean>(READY)) return;
          const latest = (await this.ctx.storage.get<string>(CURSOR)) ?? "";
          if (latest !== cursor) return;
          const rooms = await this.rooms();
          for (const room of found) if (room) rooms.push(room);
          await this.ctx.storage.put({
            [ROOMS]: rooms,
            [CURSOR]: rows.results.at(-1)?.id ?? cursor,
            [READY]: rows.results.length < 16,
          });
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  /** 今も在籍しているルーム。RoomDO へ照合し、外れていたルームを索引から落とす（except は照合せず、索引に残したまま返り値からは外す）。 */
  async sources(
    userId: string,
    except?: string,
  ): Promise<ParticipationSource[]> {
    const rooms = await this.rooms();
    const result: ParticipationSource[] = [];
    const retained: RoomRecord[] = [];
    for (const room of rooms) {
      if (room.roomId === except) {
        retained.push(room);
        continue;
      }
      const preview = await this.room(room.roomId).participationPreview(
        userId,
        room.roomId,
        room.inviteCode,
        room.hostId,
      );
      if (preview) {
        result.push(preview);
        retained.push(room);
      }
    }
    await this.ctx.storage.put(ROOMS, retained);
    return result.sort((a, b) => a.roomId.localeCompare(b.roomId));
  }

  /**
   * ホームに出す、本人が在籍中の未完了ルーム。候補索引をRoomDOで再照合し、
   * 表示のための読み取りでは索引を書き換えない（参加操作の照合に任せる）。
   */
  async currentRooms(userId: string): Promise<ParticipationSource[] | null> {
    if (!(await this.ensure(userId))) return null;
    try {
      const rooms = await this.rooms();
      const found = await Promise.all(
        rooms.map((room) =>
          this.room(room.roomId).participationPreview(
            userId,
            room.roomId,
            room.inviteCode,
            room.hostId,
          ),
        ),
      );
      return found.flatMap((room): ParticipationSource[] =>
        room
          ? [
              {
                roomId: room.roomId,
                name: room.name,
                inviteCode: room.inviteCode,
                action: room.action,
              },
            ]
          : [],
      );
    } catch {
      return null;
    }
  }

  /** 初回の照合が済んでいるか。 */
  async ready(): Promise<boolean> {
    return (await this.ctx.storage.get<boolean>(READY)) === true;
  }

  async save(
    rooms: RoomRecord[],
    storage: Pick<DurableObjectTransaction, "put">,
  ): Promise<void> {
    await storage.put(ROOMS, rooms);
  }

  /** 抜けたルームを外し、移った先を載せる。移動の確定と同じ transaction で書く。 */
  async arrive(
    tx: DurableObjectTransaction,
    destination: RoomRecord,
    roomId: string,
    left: string[],
  ): Promise<void> {
    const rooms = (await tx.get<RoomRecord[]>(ROOMS)) ?? [];
    const current = rooms.filter(
      (room) => !left.includes(room.roomId) && room.roomId !== roomId,
    );
    current.push(destination);
    await tx.put(ROOMS, current);
  }
}
