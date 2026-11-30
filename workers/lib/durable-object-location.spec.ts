// RoomDO・AccountDO を作るときに、日本に近い場所（apac-ne）の配置ヒントを渡す。
// ヒントは最初の get() だけが使われるため、どの経路から最初に触っても渡っている必要がある。
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  DURABLE_OBJECT_LOCATION_HINT,
  namedDurableObject,
} from "./durable-object-location";

describe("namedDurableObject", () => {
  it("名前から作った ID と、apac-ne の配置ヒントを get() に渡す", () => {
    const calls: { id: string; options: unknown }[] = [];
    const namespace = {
      idFromName: (name: string) => ({ toString: () => `id:${name}` }),
      get: (id: DurableObjectId, options?: unknown) => {
        calls.push({ id: String(id), options });
        return {};
      },
    } as unknown as DurableObjectNamespace;

    namedDurableObject(namespace, "room-1");

    expect(DURABLE_OBJECT_LOCATION_HINT).toBe("apac-ne");
    expect(calls).toEqual([
      { id: "id:room-1", options: { locationHint: "apac-ne" } },
    ]);
  });

  it("同じ名前なら idFromName と同じ DO に届く", async () => {
    const roomId = crypto.randomUUID();
    const hinted = namedDurableObject(env.ROOM_DO, roomId);
    expect(hinted.id.equals(env.ROOM_DO.idFromName(roomId))).toBe(true);
  });
});
