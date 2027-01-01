import type { ApiWorkerEnv } from "../api-worker";
import { namedDurableObject } from "../lib/durable-object-location";
import { isCreationPublished } from "../lib/room-creation";
import type { RoomDO } from "../room/room-do";

export type ContinuationOrigin = {
  originRoomId: string;
  continuationId: string;
  continuation: ReturnType<typeof namedDurableObject<RoomDO>>;
};

/** 本人が見返せる成果の、続きのルーム。成果が見返せない・続きのルームが無いときは null。中の人かは続きのルームが確かめる。 */
export async function continuationFor(
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
): Promise<ContinuationOrigin | null> {
  if (!(await isCreationPublished(env.DB, roomId))) return null;
  const continuationId = await namedDurableObject(
    env.ROOM_DO,
    roomId,
  ).getContinuationRoomForViewer(userId);
  if (!continuationId) return null;
  return {
    originRoomId: roomId,
    continuationId,
    continuation: namedDurableObject(env.ROOM_DO, continuationId),
  };
}
