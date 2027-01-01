// 成果の PRD を、閲覧者どうしが同じ文を文字単位で同時に書けること（Yjs）を確かめる。
// 書いた文字は RoomDO に残り、節の版（REST・MCP が読む）へ写り、AI の書き込みも打っている人へ届く。
import { evictDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import { describe, expect, it } from "vitest";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import {
  PRD_SECTION_BODY_MAX,
  type PrdResponse,
} from "../contracts/outcome-prd";
import {
  PRD_DOC_CLOSE_FORBIDDEN,
  PRD_DOC_CLOSE_INVALID,
  PRD_DOC_CLOSE_SESSION,
  PRD_DOC_CURSORS_PER_SOCKET,
  PRD_DOC_MESSAGE_AWARENESS,
  PRD_DOC_MESSAGE_SYNC,
  prdDocTextKey,
} from "../contracts/outcome-prd-doc";
import worker from "./api-worker";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

const host = {
  sub: "74111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "host@test.invalid",
};
const guest = {
  sub: "75222222-2222-4222-8222-222222222222",
  name: "Guest",
  email: "guest@test.invalid",
};
const outsider = {
  sub: "76333333-3333-4333-8333-333333333333",
  name: "Other",
  email: "other@test.invalid",
};

async function request(
  roomId: string,
  user: TestUser = host,
  body?: unknown,
): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test/api/completed-rooms/${roomId}/prd`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Cookie: await sessionCookieFor(user),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}

async function upgrade(
  roomId: string,
  user: TestUser | null,
  headers: Record<string, string> = { Upgrade: "websocket" },
): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test/api/completed-rooms/${roomId}/prd/ws`, {
      headers: {
        ...headers,
        ...(user ? { Cookie: await sessionCookieFor(user) } : {}),
      },
    }),
    env,
  );
}

type Peer = {
  doc: Y.Doc;
  text(section: string): string;
  /** 他の人のカーソル（awareness）。clientID ごとの最新の状態。 */
  others: Map<number, Record<string, unknown> | null>;
  send(bytes: Uint8Array): void;
  sendAwareness(state: Record<string, unknown>): void;
  /** 条件を満たすまで待つ。届かなければ失敗にする。 */
  until(check: () => boolean): Promise<void>;
  closed: Promise<{ code: number; reason: string }>;
  close(): void;
};

const REMOTE = Symbol("remote");

// y-websocket と同じ手順で同期する、テスト用の最小のクライアント。
async function connect(roomId: string, user: TestUser): Promise<Peer> {
  const response = await upgrade(roomId, user);
  expect(response.status).toBe(101);
  const ws = response.webSocket;
  if (!ws) throw new Error("webSocket missing on 101 response");
  ws.accept();
  // サーバーが閉じた後に打った分は送らない（閉じた接続へは送れない）。
  const send = (bytes: Uint8Array) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(bytes);
  };
  const doc = new Y.Doc();
  const others = new Map<number, Record<string, unknown> | null>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  let resolveClosed: (value: { code: number; reason: string }) => void =
    () => {};
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    resolveClosed = resolve;
  });
  ws.addEventListener("close", (event) => {
    resolveClosed({ code: event.code, reason: event.reason });
    notify();
  });
  // テストの実行環境では、バイナリが Blob で届く。届いた順に読む。
  let received = Promise.resolve();
  ws.addEventListener("message", (event) => {
    received = received.then(async () => {
      const raw = event.data as ArrayBuffer | Blob;
      handle(
        new Uint8Array(raw instanceof Blob ? await raw.arrayBuffer() : raw),
      );
    });
  });
  const handle = (data: Uint8Array) => {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);
    if (type === PRD_DOC_MESSAGE_SYNC) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
      syncProtocol.readSyncMessage(decoder, encoder, doc, REMOTE);
      if (encoding.length(encoder) > 1) send(encoding.toUint8Array(encoder));
    } else if (type === PRD_DOC_MESSAGE_AWARENESS) {
      const update = decoding.createDecoder(
        decoding.readVarUint8Array(decoder),
      );
      const count = decoding.readVarUint(update);
      for (let i = 0; i < count; i++) {
        const clientId = decoding.readVarUint(update);
        decoding.readVarUint(update);
        const state = JSON.parse(decoding.readVarString(update)) as Record<
          string,
          unknown
        > | null;
        others.set(clientId, state);
      }
    }
    notify();
  };
  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    send(encoding.toUint8Array(encoder));
  });
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(encoder, doc);
  send(encoding.toUint8Array(encoder));
  let clock = 0;
  return {
    doc,
    text: (section) => doc.getText(prdDocTextKey(section)).toString(),
    others,
    send,
    sendAwareness(state) {
      clock += 1;
      const update = encoding.createEncoder();
      encoding.writeVarUint(update, 1);
      encoding.writeVarUint(update, doc.clientID);
      encoding.writeVarUint(update, clock);
      encoding.writeVarString(update, JSON.stringify(state));
      const message = encoding.createEncoder();
      encoding.writeVarUint(message, PRD_DOC_MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(message, encoding.toUint8Array(update));
      send(encoding.toUint8Array(message));
    },
    until(check) {
      if (check()) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          listeners.delete(listener);
          reject(new Error("届くのを待ちきれませんでした"));
        }, 3000);
        const listener = () => {
          if (!check()) return;
          clearTimeout(timer);
          listeners.delete(listener);
          resolve();
        };
        listeners.add(listener);
      });
    },
    closed,
    close: () => ws.close(),
  };
}

async function complete() {
  const room = await createRoomAs(host);
  await joinRoomAs(guest, room.inviteCode);
  await runInRoomDO(room.roomId, async (instance, state) => {
    await instance.setPhase({ kind: "step", phase: 3, step: 5 }, host.sub);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        host.sub,
        new Date().toISOString(),
      );
  });
  await endTimerForTest(room.roomId);
  const socket = await connectRoomAs(host, room.roomId);
  await socket.next();
  socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
  expect(await socket.next()).toMatchObject({ type: "outcome:published" });
  // 部屋の WebSocket は PRD の同時編集とは別の接続。ここで閉じ、PRD の接続だけで確かめる。
  socket.close();
  return room;
}

async function section(roomId: string, key: string, user: TestUser = host) {
  const response = await request(roomId, user);
  expect(response.status).toBe(200);
  const prd = (await response.json()) as PrdResponse;
  const found = prd.sections.find((item) => item.key === key);
  if (!found) throw new Error(`節がありません: ${key}`);
  return found;
}

function updateRows(roomId: string) {
  return runInRoomDO(
    roomId,
    (_instance, state) =>
      state.storage.sql
        .exec<{ count: number }>(
          "SELECT COUNT(*) AS count FROM outcome_prd_doc_updates",
        )
        .toArray()[0]?.count ?? 0,
  );
}

describe("成果の PRD の同時編集", () => {
  it("WebSocket でない・未認証・閲覧者でない・完了前は接続させない", async () => {
    const before = await createRoomAs(host);
    expect((await upgrade(before.roomId, host)).status).toBe(404);
    const room = await complete();
    expect((await upgrade(room.roomId, host, {})).status).toBe(426);
    expect((await upgrade(room.roomId, null)).status).toBe(401);
    // 閲覧者でないときと成果が無いときは、本文まで同じ 404 にする。
    const notViewer = await upgrade(room.roomId, outsider);
    const missing = await upgrade(crypto.randomUUID(), host);
    expect(notViewer.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await notViewer.text()).toBe(await missing.text());
    expect((await upgrade("not-a-uuid", host)).status).toBe(404);
  });

  it("2 人の閲覧者が同じ節を打つと、互いの文字が届いて同じ文になる", async () => {
    const room = await complete();
    const a = await connect(room.roomId, host);
    const b = await connect(room.roomId, guest);
    a.doc.getText(prdDocTextKey("problem")).insert(0, "雨の日に");
    await b.until(() => b.text("problem") === "雨の日に");
    // 同じ位置へほぼ同時に足しても、両方の文字が残り、同じ順に並ぶ。
    a.doc.getText(prdDocTextKey("problem")).insert(4, "A");
    b.doc.getText(prdDocTextKey("problem")).insert(4, "B");
    await a.until(() => a.text("problem").length === 6);
    await b.until(() => b.text("problem").length === 6);
    expect(a.text("problem")).toBe(b.text("problem"));
    expect(a.text("problem")).toMatch(/^雨の日に(AB|BA)$/);
    a.close();
    b.close();
  });

  it("打った文字は節の版へ写り、REST で読め、あとから来た人にも届く", async () => {
    const room = await complete();
    const a = await connect(room.roomId, host);
    a.doc.getText(prdDocTextKey("users")).insert(0, "通勤する人");
    await new Promise((resolve) => setTimeout(resolve, 150));
    const written = await section(room.roomId, "users", guest);
    expect(written).toMatchObject({
      body: "通勤する人",
      revision: 1,
      author: "person",
    });
    a.close();
    const late = await connect(room.roomId, guest);
    await late.until(() => late.text("users") === "通勤する人");
    late.close();
  });

  it("同時編集の前に REST で書いた節が、最初の文として入る", async () => {
    const room = await complete();
    const saved = await request(room.roomId, host, {
      section: "solution",
      revision: 0,
      body: "先に書いた案",
    });
    expect(saved.status).toBe(200);
    const peer = await connect(room.roomId, guest);
    await peer.until(() => peer.text("solution") === "先に書いた案");
    peer.close();
  });

  it("人が打っている節へ AI（REST・MCP と同じ経路）が書くと、打っている人へ届き、古い版での上書きは 409 にする", async () => {
    const room = await complete();
    const peer = await connect(room.roomId, guest);
    const before = await section(room.roomId, "metrics");
    const saved = await request(room.roomId, host, {
      section: "metrics",
      revision: before.revision,
      body: "週に 3 回使う",
    });
    expect(saved.status).toBe(200);
    await peer.until(() => peer.text("metrics") === "週に 3 回使う");
    const aiRevision = (await section(room.roomId, "metrics")).revision;
    // 人が続けて打つと版が進み、AI が読んだ版のままでは上書きできない。
    peer.doc.getText(prdDocTextKey("metrics")).insert(0, "毎朝 ");
    await new Promise((resolve) => setTimeout(resolve, 100));
    const stale = await request(room.roomId, host, {
      section: "metrics",
      revision: aiRevision,
      body: "古い版からの上書き",
    });
    expect(stale.status).toBe(409);
    expect(peer.text("metrics")).toBe("毎朝 週に 3 回使う");
    peer.close();
  });

  it.each([
    ["絵文字を別の絵文字に替える", "🟡 予定", "🟢 予定"],
    ["後ろの半分が同じ絵文字に替える", "🔖 予定", "🤖 予定"],
    [
      "絵文字で始まる行の前に行を足す",
      "- 📱 写真を撮る",
      "- 📊 集計を見る\n- 📱 写真を撮る",
    ],
  ])(
    "AI の保存で%sと、打っている人の画面も節の版もその文になり、次の保存も通る",
    async (_name, before, after) => {
      const room = await complete();
      const peer = await connect(room.roomId, guest);
      peer.doc.getText(prdDocTextKey("features")).insert(0, before);
      await new Promise((resolve) => setTimeout(resolve, 100));
      const save = async (body: string) =>
        request(room.roomId, host, {
          section: "features",
          revision: (await section(room.roomId, "features")).revision,
          body,
        });
      expect((await save(after)).status).toBe(200);
      await peer.until(() => peer.text("features") !== before);
      expect(peer.text("features")).toBe(after);
      expect((await section(room.roomId, "features")).body).toBe(after);
      expect((await save("書き直し")).status).toBe(200);
      peer.close();
    },
  );

  it.each(["保存", "同時編集"])(
    "%sで半分だけの文字が入っても、置き換えた字でそろい、読んだ版のままの保存が通る",
    async (by) => {
      const room = await complete();
      const peer = await connect(room.roomId, guest);
      const broken = "x\ud83d y";
      const save = async (body: string) =>
        request(room.roomId, host, {
          section: "features",
          revision: (await section(room.roomId, "features")).revision,
          body,
        });
      if (by === "保存") expect((await save(broken)).status).toBe(200);
      else peer.doc.getText(prdDocTextKey("features")).insert(0, broken);
      await peer.until(() => peer.text("features") !== "");
      await new Promise((resolve) => setTimeout(resolve, 100));
      const { body, revision } = await section(room.roomId, "features");
      expect(body).toBe("x\ufffd y");
      expect((await section(room.roomId, "features")).revision).toBe(revision);
      expect((await save("書き直し")).status).toBe(200);
      await peer.until(() => peer.text("features") === "書き直し");
      peer.close();
    },
  );

  it("誰も打たないまま RoomDO が休んだ後に AI が書いても、開いている人へ届く", async () => {
    const room = await complete();
    const peer = await connect(room.roomId, guest);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await evictDurableObject(
      env.ROOM_DO.get(env.ROOM_DO.idFromName(room.roomId)),
    );
    const saved = await request(room.roomId, host, {
      section: "problem",
      revision: 0,
      body: "AI の課題",
    });
    expect(saved.status).toBe(200);
    await peer.until(() => peer.text("problem") === "AI の課題");
    peer.close();
  });

  it("相手のカーソルが届き、名前と色はサーバーが決めた参加者の名前と付箋の色になる", async () => {
    const room = await complete();
    const a = await connect(room.roomId, host);
    const b = await connect(room.roomId, guest);
    a.sendAwareness({ user: { name: "なりすまし", colorId: "偽の色" } });
    await b.until(() => b.others.has(a.doc.clientID));
    const hostColor = await runInRoomDO(
      room.roomId,
      (_instance, state) =>
        state.storage.sql
          .exec<{ color: string }>(
            "SELECT color FROM member_color_assignments WHERE user_id=?",
            host.sub,
          )
          .toArray()[0]?.color,
    );
    expect(hostColor).toBeTruthy();
    // 名前と色（ボードの付箋と同じ色）はサーバーが決め、本人の申告は使わない。
    expect(b.others.get(a.doc.clientID)).toMatchObject({
      user: { name: "Host", colorId: hostColor },
    });
    // 抜けた人のカーソルは消える。
    a.close();
    await b.until(() => b.others.get(a.doc.clientID) === null);
    b.close();
  });

  it("節の上限を超えた分は切り、節でない場所への書き込みは切断して残さない", async () => {
    const room = await complete();
    const peer = await connect(room.roomId, host);
    peer.doc
      .getText(prdDocTextKey("features"))
      .insert(0, "あ".repeat(PRD_SECTION_BODY_MAX + 10));
    await peer.until(
      () => peer.text("features").length === PRD_SECTION_BODY_MAX,
    );
    const bad = new Y.Doc();
    bad.getMap("不正な場所").set("x", "y");
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(bad));
    peer.send(encoding.toUint8Array(encoder));
    expect((await peer.closed).code).toBe(PRD_DOC_CLOSE_INVALID);
    const stored = await runInRoomDO(room.roomId, (_instance, state) => {
      const doc = new Y.Doc();
      for (const row of state.storage.sql
        .exec<{ data: ArrayBuffer }>(
          "SELECT data FROM outcome_prd_doc_updates ORDER BY seq",
        )
        .toArray())
        Y.applyUpdate(doc, new Uint8Array(row.data));
      return [...doc.share.keys()];
    });
    expect(stored).not.toContain("不正な場所");
    expect((await section(room.roomId, "features")).body).toHaveLength(
      PRD_SECTION_BODY_MAX,
    );
  });

  it("節の上限に絵文字がかかるときは、絵文字ごと切る", async () => {
    const room = await complete();
    const peer = await connect(room.roomId, host);
    const kept = "あ".repeat(PRD_SECTION_BODY_MAX - 1);
    peer.doc.getText(prdDocTextKey("features")).insert(0, `${kept}😀`);
    await peer.until(
      () => peer.text("features").length <= PRD_SECTION_BODY_MAX,
    );
    expect(peer.text("features")).toBe(kept);
    expect((await section(room.roomId, "features")).body).toBe(kept);
    peer.close();
  });

  it("成果の期限が過ぎたら書き込みを受けず、セッションが切れた接続は閉じる", async () => {
    const room = await complete();
    const a = await connect(room.roomId, host);
    const b = await connect(room.roomId, guest);
    await runInRoomDO(room.roomId, (_instance, state) => {
      for (const socket of state.getWebSockets()) {
        const attachment = socket.deserializeAttachment() as {
          userId?: string;
        } | null;
        if (attachment?.userId === host.sub)
          socket.serializeAttachment({ ...attachment, sessionExpiresAt: 1 });
      }
    });
    a.doc.getText(prdDocTextKey("problem")).insert(0, "切れた後");
    expect((await a.closed).code).toBe(PRD_DOC_CLOSE_SESSION);
    await runInRoomDO(room.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE completed_room SET expires_at=? WHERE id=1",
        Date.now() - 1,
      );
    });
    b.doc.getText(prdDocTextKey("problem")).insert(0, "期限の後");
    expect((await b.closed).code).toBe(PRD_DOC_CLOSE_FORBIDDEN);
    const texts = await runInRoomDO(room.roomId, (_instance, state) => {
      const doc = new Y.Doc();
      for (const row of state.storage.sql
        .exec<{ data: ArrayBuffer }>("SELECT data FROM outcome_prd_doc_updates")
        .toArray())
        Y.applyUpdate(doc, new Uint8Array(row.data));
      return doc.getText(prdDocTextKey("problem")).toString();
    });
    expect(texts).toBe("");
  });

  it("権限を失った接続は、自分で何も送らなくても、ほかの人の文字とカーソルを受け取らずに閉じる", async () => {
    const room = await complete();
    const a = await connect(room.roomId, host);
    const silent = await connect(room.roomId, guest);
    // 同期を終えてから権限を失わせ、以後は silent から何も送らない。
    a.doc.getText(prdDocTextKey("problem")).insert(0, "前");
    await silent.until(() => silent.text("problem") === "前");
    await new Promise((resolve) => setTimeout(resolve, 100));
    await runInRoomDO(room.roomId, (_instance, state) => {
      for (const socket of state.getWebSockets()) {
        const attachment = socket.deserializeAttachment() as {
          userId?: string;
        } | null;
        if (attachment?.userId === guest.sub)
          socket.serializeAttachment({ ...attachment, sessionExpiresAt: 1 });
      }
    });
    a.doc.getText(prdDocTextKey("problem")).insert(1, "見せない文");
    a.sendAwareness({ user: {} });
    expect((await silent.closed).code).toBe(PRD_DOC_CLOSE_SESSION);
    expect(silent.text("problem")).toBe("前");
    expect(silent.others.size).toBe(0);
    a.close();
  });

  it("ほかの接続のカーソルの clientID は使えず、1 つの接続が出せるカーソルの数にも上限がある", async () => {
    const room = await complete();
    const a = await connect(room.roomId, host);
    const b = await connect(room.roomId, guest);
    const watcher = await connect(room.roomId, host);
    a.sendAwareness({ user: {}, cursor: "a" });
    await watcher.until(() => watcher.others.has(a.doc.clientID));
    // B が A の clientID でカーソルを出そうとしても、A のままにする。
    const forged = encoding.createEncoder();
    encoding.writeVarUint(forged, 1);
    encoding.writeVarUint(forged, a.doc.clientID);
    encoding.writeVarUint(forged, 99);
    encoding.writeVarString(forged, JSON.stringify({ cursor: "b" }));
    const message = encoding.createEncoder();
    encoding.writeVarUint(message, PRD_DOC_MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(message, encoding.toUint8Array(forged));
    b.send(encoding.toUint8Array(message));
    // 1 つの接続から大量の clientID を出しても、上限を超えた分は配らない。
    const many = encoding.createEncoder();
    encoding.writeVarUint(many, 50);
    for (let i = 0; i < 50; i++) {
      encoding.writeVarUint(many, 1_000_000 + i);
      encoding.writeVarUint(many, 1);
      encoding.writeVarString(many, "{}");
    }
    const flood = encoding.createEncoder();
    encoding.writeVarUint(flood, PRD_DOC_MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(flood, encoding.toUint8Array(many));
    b.send(encoding.toUint8Array(flood));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(watcher.others.get(a.doc.clientID)).toMatchObject({ cursor: "a" });
    const flooded = [...watcher.others.keys()].filter(
      (id) => id >= 1_000_000 && id < 1_000_050,
    );
    expect(flooded.length).toBeLessThanOrEqual(PRD_DOC_CURSORS_PER_SOCKET);
    a.close();
    b.close();
    watcher.close();
  });

  it("書き込みが積もったら 1 行にまとめ、まとめた後も同じ文を読める", async () => {
    const room = await complete();
    const peer = await connect(room.roomId, host);
    // 固定の時間で待たず、サーバーが 260 回の書き込みをすべて受けて配り終えたのを見てから数える。
    // 読み取りが WebSocket の処理の途中に割り込む実行環境では、時間待ちだと途中の行数が見える。
    const watcher = await connect(room.roomId, guest);
    const text = peer.doc.getText(prdDocTextKey("openQuestions"));
    for (let i = 0; i < 260; i++) text.insert(text.length, "x");
    await watcher.until(
      () => watcher.text("openQuestions") === "x".repeat(260),
    );
    expect(await updateRows(room.roomId)).toBeLessThan(100);
    watcher.close();
    peer.close();
    const other = await connect(room.roomId, guest);
    await other.until(() => other.text("openQuestions") === "x".repeat(260));
    other.close();
  });

  it("最後の人が抜けたら、REST で読む前でも節の版へ写す", async () => {
    const room = await complete();
    const peer = await connect(room.roomId, host);
    peer.doc.getText(prdDocTextKey("outOfScope")).insert(0, "決済はやらない");
    await new Promise((resolve) => setTimeout(resolve, 100));
    peer.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const rows = await runInRoomDO(room.roomId, (_instance, state) =>
      state.storage.sql
        .exec<{ body: string }>(
          "SELECT body FROM outcome_prd_versions WHERE section='outOfScope'",
        )
        .toArray(),
    );
    expect(rows.map((row) => row.body)).toEqual(["決済はやらない"]);
  });
});
