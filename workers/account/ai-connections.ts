// 本人の AI のつながり（ADR 0055）。許可した・外した時刻と、AI が席を作ったルームを、アカウントごとに覚える。
// 退会では AccountDO の保存ごと消える。
const AI_SEAT_ROOMS = "ai-seat-rooms";
const AI_DISCONNECTED_AT = "ai-disconnected-at";
const AI_CONNECTIONS = "ai-connections";
type AiConnectionRecord = { clientId: string; connectedAt: number };
const AI_CONNECTION_RECORD_MS = 30 * 24 * 60 * 60 * 1000;

export type AiConnectionView = {
  disconnectedAt: number | null;
  connections: AiConnectionRecord[];
};

export class AiConnections {
  constructor(private readonly storage: DurableObjectStorage) {}

  /**
   * 本人の AI が席を作るルームを覚える。招待コードで入った、本人が参加者でないルームの席も
   * 「外す」で外せるようにする（ADR 0055）。外す前に許可したトークン（connectedAt が外した時刻より前、
   * または記録の無い古い許可）は、無効が行き渡る前でも入らせず false を返す。退会で消える。
   */
  async rememberSeatRoom(
    roomId: string,
    connectedAt: number | null,
  ): Promise<boolean> {
    if (!(await this.allowed(connectedAt))) return false;
    const rooms = (await this.storage.get<string[]>(AI_SEAT_ROOMS)) ?? [];
    if (!rooms.includes(roomId))
      await this.storage.put(AI_SEAT_ROOMS, [...rooms, roomId]);
    return true;
  }
  /**
   * そのトークンの許可が、本人が最後に外した後か（一度も外していなければ常に true）。
   * 外す前の許可（記録の無い古い許可を含む）は false。
   */
  async allowed(connectedAt: number | null): Promise<boolean> {
    const disconnectedAt = await this.storage.get<number>(AI_DISCONNECTED_AT);
    return (
      disconnectedAt === undefined ||
      (connectedAt !== null && connectedAt >= disconnectedAt)
    );
  }
  /**
   * 本人が AI を許可した。KV の許可の一覧は結果整合で、許可・外した直後は古いことがあるので、
   * 「自分の AI をつなぐ」の表示のために、つなぐ先（client）ごとに最後に許可した時刻を覚える。
   */
  async record(clientId: string, connectedAt: number): Promise<void> {
    // 使われなくなった許可は 30 日で切れるので、それより古い記録は持たない。
    const connections = (await this.connections()).filter(
      (entry) =>
        entry.clientId !== clientId &&
        connectedAt - entry.connectedAt < AI_CONNECTION_RECORD_MS,
    );
    await this.storage.put(AI_CONNECTIONS, [
      ...connections,
      { clientId, connectedAt },
    ]);
  }
  /** つながりの表示の補い。最後に外した時刻と、つなぐ先ごとに最後に許可した時刻。 */
  async view(): Promise<AiConnectionView> {
    return {
      disconnectedAt:
        (await this.storage.get<number>(AI_DISCONNECTED_AT)) ?? null,
      connections: await this.connections(),
    };
  }
  private async connections(): Promise<AiConnectionRecord[]> {
    return (await this.storage.get<AiConnectionRecord[]>(AI_CONNECTIONS)) ?? [];
  }
  /** 本人が AI を外した。外した時刻を残し、AI が席を作ったルームを返す。 */
  async disconnect(): Promise<string[]> {
    await this.storage.put(AI_DISCONNECTED_AT, Date.now());
    // 外す前の許可の記録は、もう補いに使わない。
    await this.storage.delete(AI_CONNECTIONS);
    return (await this.storage.get<string[]>(AI_SEAT_ROOMS)) ?? [];
  }
  /** 退会のため、本人の AI が席を作ったルームを返す。 */
  async seatRoomIds(): Promise<string[]> {
    return (await this.storage.get<string[]>(AI_SEAT_ROOMS)) ?? [];
  }
}
