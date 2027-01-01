// ルームの作成と並べて張り始める接続（GET /api/room-creations/:requestId/ws）。
// 作成が終わって本人がメンバーになるまで何も返さず、終わった後は /api/rooms/:id/ws と同じ確認を通す。
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { issueCreationId } from "../contracts/room-creation";
import { parseServerMessage } from "../contracts/server-messages";
import type { AccountDO } from "./account/account-do";
import { sessionCookieFor, type TestUser } from "./test-helpers";

function user(name: string): TestUser {
  const sub = crypto.randomUUID();
  return { sub, name, email: `${sub}@test.invalid` };
}
async function connect(
  who: TestUser,
  requestId: string,
  headers: Record<string, string> = { Upgrade: "websocket" },
) {
  return exports.default.fetch(
    `https://api.test/api/room-creations/${requestId}/ws`,
    { headers: { ...headers, Cookie: await sessionCookieFor(who) } },
  );
}
async function create(who: TestUser, requestId: string, name = "") {
  return exports.default.fetch("https://api.test/api/rooms", {
    method: "POST",
    headers: {
      Cookie: await sessionCookieFor(who),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requestId, expectedPrincipal: who.sub, name }),
  });
}
async function firstMessage(response: Response) {
  const ws = response.webSocket;
  if (!ws) throw new Error("WebSocket がありません。");
  const message = new Promise((resolve) =>
    ws.addEventListener(
      "message",
      (event) => resolve(parseServerMessage(event.data)),
      { once: true },
    ),
  );
  ws.accept();
  const result = await message;
  ws.close();
  return result;
}
const account = (who: TestUser) =>
  env.ACCOUNT_DO.get(
    env.ACCOUNT_DO.idFromName(who.sub),
  ) as DurableObjectStub<AccountDO>;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("作成と並べて張る接続", () => {
  it("作成の要求より先に届いても、作成が終わるまで返事をせず、終わったら本人のいる最初の状態を届ける", async () => {
    const host = user("Host");
    const { requestId } = issueCreationId();
    let answered = false;
    const connecting = connect(host, requestId).finally(() => {
      answered = true;
    });
    await pause(100);
    expect(answered).toBe(false);

    const created = await create(host, requestId);
    expect(created.status).toBe(200);
    const response = await connecting;
    expect(response.status).toBe(101);
    expect(await firstMessage(response)).toMatchObject({
      type: "snapshot",
      members: [{ userId: host.sub }],
    });
  });

  it("作成が終わった後に届いても、そのルームへつながる", async () => {
    const host = user("Host");
    const { requestId } = issueCreationId();
    expect((await create(host, requestId)).status).toBe(200);
    // AccountDO が作り直されて、覚えていた結果が無くなっていてもつながる。
    await runInDurableObject(account(host), (instance) => {
      (instance as unknown as { lastCreation: unknown }).lastCreation =
        undefined;
    });
    const response = await connect(host, requestId);
    expect(response.status).toBe(101);
    expect(await firstMessage(response)).toMatchObject({ type: "snapshot" });
  });

  it("ほかの人の作成要求の ID では、作成の前でも後でもつながらない", async () => {
    const host = user("Host");
    const outsider = user("Outsider");
    const { requestId } = issueCreationId();
    const wait = () =>
      account(outsider).waitForCreation(outsider.sub, requestId, 50);
    expect(await wait()).toBeNull();
    const during = wait();
    expect((await create(host, requestId)).status).toBe(200);
    expect(await during).toBeNull();
    expect(await wait()).toBeNull();
  });

  it("作成が断られたら、待たせずに 404 を返す", async () => {
    const host = user("Host");
    // 受付の期限を過ぎた作成要求。
    const { requestId } = issueCreationId(Date.now() - 25 * 60 * 60 * 1000);
    const connecting = connect(host, requestId);
    await pause(50);
    expect((await create(host, requestId)).status).not.toBe(200);
    expect((await connecting).status).toBe(404);
  });

  it("作った人がもうメンバーでなければ、作成が終わっていてもつながらない", async () => {
    const host = user("Host");
    const { requestId } = issueCreationId();
    const { roomId } = (await (await create(host, requestId)).json()) as {
      roomId: string;
    };
    const left = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/leave`,
      { method: "POST", headers: { Cookie: await sessionCookieFor(host) } },
    );
    expect(left.ok).toBe(true);
    expect((await connect(host, requestId)).status).toBe(404);
  });

  it("作成が来ないまま時間が過ぎたら、待つのをやめる", async () => {
    const host = user("Host");
    const { requestId } = issueCreationId();
    expect(
      await account(host).waitForCreation(host.sub, requestId, 20),
    ).toBeNull();
    await runInDurableObject(account(host), (instance) =>
      expect(
        (instance as unknown as { creationWaiters: Map<string, unknown> })
          .creationWaiters.size,
      ).toBe(0),
    );
  });

  it("ログインしていない・形の違う ID・WebSocket でない要求は受けない", async () => {
    const host = user("Host");
    const { requestId } = issueCreationId();
    const anonymous = await exports.default.fetch(
      `https://api.test/api/room-creations/${requestId}/ws`,
      { headers: { Upgrade: "websocket" } },
    );
    expect(anonymous.status).toBe(401);
    expect((await connect(host, "not-a-request")).status).toBe(404);
    expect((await connect(host, requestId, {})).status).toBe(426);
  });
});
