// RoomDO の WebSocket プロトコルのテスト。
// Supabase 時代の pgTAP テストのうち付箋の認可仕様をプロトコル境界に移植した:
// - メンバーは他人の付箋の content / 位置を更新できる（共同編集）
// - author 以外は削除できない（forbidden エラー、付箋は残る）
// - authorId の書き換えは「そもそもメッセージが存在しない」ため構造的に不可能
//   （旧: 列レベル GRANT。update-content が authorId を変えないことをここで固定する）
//   なお roomId はプロトコルに現れない（note には含まれない）
// 加えて PoC の同期セマンティクスを検証する:
// - note:drag は永続化されず、送信者自身にはエコーされない
// - 再接続時は snapshot で現在状態へ復帰できる（R1 復帰パス）
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  NOTE_SPAWN_JITTER,
  NOTE_SPAWN_X_MIN,
  NOTE_SPAWN_Y_MIN,
} from "../contracts/board";
import { buildLobbyPhase, buildPhaseStep } from "../contracts/phase.fixture";
import {
  NOTE_COLOR_PALETTE,
  type ServerMessage,
} from "../contracts/room-protocol";
import { parseServerMessage } from "../contracts/server-messages";
import { NOTE_DRAG_START_RATE_LIMIT_PER_MINUTE } from "./room/drag-operations";
import {
  arrangeSharingComplete,
  arrangeSharingPresenter,
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  endTimerForTest,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  startTimerForTest,
  type TestUser,
} from "./test-helpers";

const OWNER: TestUser = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "owner@example.test",
  name: "Owner",
};
const MEMBER: TestUser = {
  sub: "22222222-2222-4222-8222-222222222222",
  email: "member@example.test",
  name: "Member",
};
const NOTE_COLOR_PATTERN = new RegExp(`^(${NOTE_COLOR_PALETTE.join("|")})$`);
const LOBBY = buildLobbyPhase();
const roomIdBySocket = new WeakMap<RoomSocket, string>();

// 2ユーザーが同じルームに接続した状態を作る（snapshot 受信済み）。
async function setupRoom(memberUser: TestUser = MEMBER): Promise<{
  roomId: string;
  owner: RoomSocket;
  member: RoomSocket;
}> {
  const { roomId, inviteCode } = await createRoomAs(OWNER);
  await joinRoomAs(memberUser, inviteCode);

  const owner = await connectRoomAs(OWNER, roomId);
  const ownerSnapshot = await owner.next();
  expect(ownerSnapshot.type).toBe("snapshot");

  const member = await connectRoomAs(memberUser, roomId);
  const memberSnapshot = await member.next();
  expect(memberSnapshot.type).toBe("snapshot");

  roomIdBySocket.set(owner, roomId);
  roomIdBySocket.set(member, roomId);

  return { roomId, owner, member };
}

// setupRoom に加えて、ホストが start_phase でボードを開始した状態を作る。
// lobby 中のボード変更系メッセージは境界で拒否されるため、
// note / group 系のテストはこちらを使う。
async function setupStartedRoom(): Promise<{
  roomId: string;
  owner: RoomSocket;
  member: RoomSocket;
}> {
  const room = await setupRoom();
  send(room.owner, { type: "start_phase" });
  await expectType(room.owner, "phase:updated");
  await expectType(room.member, "phase:updated");

  // ボード操作の契約テストは作業中の状態から開始する。
  await startTimerForTest(room.roomId);
  return room;
}

function send(socket: RoomSocket, message: unknown): void {
  if (
    typeof message === "object" &&
    message !== null &&
    "type" in message &&
    message.type === "note:update-content"
  ) {
    const roomId = roomIdBySocket.get(socket);
    if (!roomId) throw new Error("テスト用ルームIDが見つかりません。");
    void currentPhaseExpectation(roomId).then(({ expectedRevision }) => {
      socket.ws.send(
        JSON.stringify({
          ...message,
          operationId: crypto.randomUUID(),
          expectedContentRevision: 0,
          expectedPhaseRevision: expectedRevision,
        }),
      );
    });
    return;
  }
  socket.ws.send(JSON.stringify(message));
}

async function arrangeStep(socket: RoomSocket, step: number): Promise<void> {
  const roomId = roomIdBySocket.get(socket);
  if (!roomId) throw new Error("テスト用ルームIDが見つかりません。");
  await runInRoomDO(roomId, (instance) =>
    instance.setPhase(buildPhaseStep(step), OWNER.sub),
  );
  if (step === 2) await arrangeSharingPresenter(roomId, OWNER.sub);
}

function storedHostId(roomId: string): Promise<string | null> {
  return runInRoomDO(roomId, (_instance, state) => {
    const row = state.storage.sql
      .exec("SELECT host_id FROM room_owner WHERE id = 1")
      .toArray()[0] as { host_id: string | null } | undefined;
    return row?.host_id ?? null;
  });
}

async function expectType<T extends ServerMessage["type"]>(
  socket: RoomSocket,
  type: T,
): Promise<Extract<ServerMessage, { type: T }>> {
  let message = await socket.next();
  while (
    (message.type === "note:content-saved" && type !== "note:content-saved") ||
    (message.type === "presenter-follow:status" &&
      type !== "presenter-follow:status")
  ) {
    message = await socket.next();
  }

  expect(message.type).toBe(type);
  return message as Extract<ServerMessage, { type: T }>;
}

// owner の付箋を1枚作り、全接続がイベントを消化した状態にする。
async function createNote(room: {
  owner: RoomSocket;
  member: RoomSocket;
}): Promise<string> {
  await arrangeStep(room.owner, 1);
  send(room.owner, {
    type: "note:create",
    content: "テスト用の共有付箋",
  });
  const drafted = await expectType(room.owner, "note:inserted");
  expect(drafted.note.visibility).toBe("private");
  await arrangeStep(room.owner, 2);
  send(room.owner, {
    type: "note:publish",
    noteId: drafted.note.id,
    x: 100,
    y: 100,
  });
  await expectType(room.owner, "note:inserted");
  await expectType(room.member, "note:inserted");
  return drafted.note.id;
}

describe("snapshot（接続・再接続の復帰パス）", () => {
  it("接続直後に付箋一覧が届く（roomId はプロトコルに現れない）", async () => {
    const { roomId } = await createRoomAs(OWNER);
    const socket = await connectRoomAs(OWNER, roomId);
    const snapshot = await expectType(socket, "snapshot");

    expect(snapshot.notes).toEqual([]);
    expect(snapshot.members).toEqual([
      {
        userId: OWNER.sub,
        name: OWNER.name,
        color: expect.stringMatching(NOTE_COLOR_PATTERN),
        avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
      },
    ]);
    expect(snapshot.phase).toEqual(LOBBY);
    expect(snapshot).not.toHaveProperty("room");
    expect(snapshot).not.toHaveProperty("self");
    socket.close();
  });

  it("再接続すると、切断中を含む全ての確定状態が snapshot に反映されている", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    // member が切断している間に owner（書いた本人）が本文と位置を確定する。
    // 共有付箋の書き換え・移動は Step 1-2（共有する）の仕様。
    member.close();
    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:update-content",
      noteId,
      content: "切断中の更新",
    });
    await expectType(owner, "note:updated");
    send(owner, { type: "note:move", noteId, x: 640, y: 480 });
    await expectType(owner, "note:updated");

    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.notes).toHaveLength(1);
    expect(snapshot.notes[0]).toMatchObject({
      id: noteId,
      content: "切断中の更新",
      x: 640,
      y: 480,
      authorId: OWNER.sub,
    });
    // members にも両方が居る（切断中も RoomDO の members は不変）
    expect(snapshot.members).toEqual([
      {
        userId: OWNER.sub,
        name: OWNER.name,
        color: expect.stringMatching(NOTE_COLOR_PATTERN),
        avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
      },
      {
        userId: MEMBER.sub,
        name: MEMBER.name,
        color: expect.stringMatching(NOTE_COLOR_PATTERN),
        avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
      },
    ]);
    // 移動後の Step 1-2 が復元される。
    expect(snapshot.phase).toEqual(buildPhaseStep(2));

    reconnected.close();
    owner.close();
  });

  it("切断中に start_phase が進んだあと再接続すると snapshot.phase が Step 1-1 になる", async () => {
    const { roomId, owner, member } = await setupRoom();
    // member が切断している間に host が Step 1-1 へ進める
    member.close();
    send(owner, { type: "start_phase" });
    await expectType(owner, "phase:updated");

    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.phase).toEqual(buildPhaseStep(1));

    reconnected.close();
    owner.close();
  });
});

describe("メンバー色と付箋色", () => {
  it("6人までのメンバーには重複しない色を割り当て、付箋は作者の退出後もその色を保つ", async () => {
    const { roomId, inviteCode } = await createRoomAs(OWNER);
    await joinRoomAs(MEMBER, inviteCode);
    const additionalMembers: TestUser[] = [
      {
        sub: "33333333-3333-4333-8333-333333333333",
        email: "member-3@example.test",
        name: "Member 3",
      },
      {
        sub: "44444444-4444-4444-8444-444444444444",
        email: "member-4@example.test",
        name: "Member 4",
      },
      {
        sub: "55555555-5555-4555-8555-555555555555",
        email: "member-5@example.test",
        name: "Member 5",
      },
      {
        sub: "66666666-6666-4666-8666-666666666666",
        email: "member-6@example.test",
        name: "Member 6",
      },
    ];
    for (const user of additionalMembers) {
      await joinRoomAs(user, inviteCode);
    }
    // 付箋色の検証はボード操作（note:create）を伴うため Step 1-1 へ進めておく。
    await runInRoomDO(roomId, (instance) =>
      instance.setPhase(buildPhaseStep(1), OWNER.sub),
    );
    await startTimerForTest(roomId);

    const member = await connectRoomAs(MEMBER, roomId);
    const memberSnapshot = await expectType(member, "snapshot");
    const colors = memberSnapshot.members.map((item) => item.color);
    expect(colors).toHaveLength(6);
    expect(new Set(colors).size).toBe(6);

    const memberColor = memberSnapshot.members.find(
      (item) => item.userId === MEMBER.sub,
    )?.color;
    expect(memberColor).toBeDefined();

    send(member, { type: "note:create" });
    const created = await expectType(member, "note:inserted");
    expect(created.note.color).toBe(memberColor);
    await runInRoomDO(roomId, (instance) =>
      instance.setPhase(buildPhaseStep(2), OWNER.sub),
    );
    await arrangeSharingPresenter(roomId, MEMBER.sub);
    send(member, {
      type: "note:publish",
      noteId: created.note.id,
      x: 100,
      y: 100,
    });
    await expectType(member, "note:inserted");

    const leaveResponse = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/leave`,
      {
        method: "POST",
        headers: { Cookie: await sessionCookieFor(MEMBER) },
      },
    );
    expect(leaveResponse.status).toBe(204);

    const owner = await connectRoomAs(OWNER, roomId);
    const ownerSnapshot = await expectType(owner, "snapshot");
    expect(ownerSnapshot.members).not.toContainEqual(
      expect.objectContaining({ userId: MEMBER.sub }),
    );
    expect(ownerSnapshot.notes).toContainEqual(
      expect.objectContaining({ id: created.note.id, color: memberColor }),
    );

    owner.close();
    member.close();
  });
});

describe("member_joined（Realtime 反映）", () => {
  it("既存メンバー接続中に第三者が REST join すると、既存メンバー全員に member_joined が届く", async () => {
    // ホスト (owner) と参加者 (member) の WS が開いた状態で、第三者が
    // /api/rooms/join すると、RoomDO 内の upsertMember が両 WS に
    // member_joined を broadcast する（Realtime 反映）。
    const { roomId, owner, member } = await setupRoom();

    const newcomer: TestUser = {
      sub: crypto.randomUUID(),
      email: `${crypto.randomUUID()}@example.test`,
      name: "Newcomer",
    };
    await joinRoomAs(newcomer, await getInviteCode(roomId, OWNER));

    // owner / member には member_joined が届く
    const toOwner = await expectType(owner, "member_joined");
    const toMember = await expectType(member, "member_joined");
    expect(toOwner).toEqual({
      type: "member_joined",
      member: {
        userId: newcomer.sub,
        name: newcomer.name,
        color: expect.stringMatching(NOTE_COLOR_PATTERN),
        avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
      },
    });
    expect(toMember).toEqual({
      type: "member_joined",
      member: {
        userId: newcomer.sub,
        name: newcomer.name,
        color: expect.stringMatching(NOTE_COLOR_PATTERN),
        avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
      },
    });

    owner.close();
    member.close();
  });

  it("第三者の新規メンバー本人の WS には member_joined が届かない（本人には snapshot.members が届く）", async () => {
    // newcomer の WS を open する直前に join 済みの場合、newcomer の
    // snapshot には自分も含めた全メンバーが含まれる。member_joined 自体は
    // 本人除外で送られない。
    const { roomId, owner, member } = await setupRoom();

    const newcomer: TestUser = {
      sub: crypto.randomUUID(),
      email: `${crypto.randomUUID()}@example.test`,
      name: "Newcomer",
    };
    await joinRoomAs(newcomer, await getInviteCode(roomId, OWNER));

    // newcomer の WS を開く
    const newSocket = await connectRoomAs(newcomer, roomId);
    // 自分の snapshot.members には自分が含まれる
    const newcomerSnapshot = await expectType(newSocket, "snapshot");
    // 同じミリ秒の参加はID順になるため、ここでは全員が含まれることを検証する。
    expect(newcomerSnapshot.members).toHaveLength(3);
    expect(newcomerSnapshot.members).toEqual(
      expect.arrayContaining([
        {
          userId: OWNER.sub,
          name: OWNER.name,
          color: expect.stringMatching(NOTE_COLOR_PATTERN),
          avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
        },
        {
          userId: MEMBER.sub,
          name: MEMBER.name,
          color: expect.stringMatching(NOTE_COLOR_PATTERN),
          avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
        },
        {
          userId: newcomer.sub,
          name: newcomer.name,
          color: expect.stringMatching(NOTE_COLOR_PATTERN),
          avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
        },
      ]),
    );

    newSocket.close();
    owner.close();
    member.close();
  });

  it("変更済みの表示名は認証名による再参加で戻らず、通知へ混入しない", async () => {
    const memberUser = {
      ...MEMBER,
      sub: crypto.randomUUID(),
      email: `${crypto.randomUUID()}@example.test`,
    };
    const { roomId, owner, member } = await setupRoom(memberUser);
    const saved = await exports.default.fetch(
      "https://api.test/api/me/display-name",
      {
        method: "PUT",
        headers: {
          Cookie: await sessionCookieFor(memberUser),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          expectedPrincipal: memberUser.sub,
          roomId,
          name: "保存した表示名",
        }),
      },
    );
    expect(saved.status).toBe(200);
    await expectType(owner, "member:renamed");
    await expectType(member, "member:renamed");
    const renamedMember = { ...memberUser, name: "Renamed Google Name" };
    await joinRoomAs(renamedMember, await getInviteCode(roomId, OWNER));
    const received = await Promise.race([
      owner.next(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
    ]);
    expect(received).toBeNull();
    const reconnect = await connectRoomAs(renamedMember, roomId);
    expect(JSON.stringify(await reconnect.next())).not.toContain(
      renamedMember.name,
    );
    reconnect.close();
    owner.close();
    member.close();
  });

  it("既存メンバーが同じ表示名で再 join しても member_joined は届かない", async () => {
    const { roomId, owner, member } = await setupRoom();
    const newcomer: TestUser = {
      sub: crypto.randomUUID(),
      email: `${crypto.randomUUID()}@example.test`,
      name: "Newcomer",
    };
    const inviteCode = await getInviteCode(roomId, OWNER);

    await joinRoomAs(MEMBER, inviteCode);
    await joinRoomAs(newcomer, inviteCode);
    const received = await expectType(owner, "member_joined");

    expect(received.member).toEqual({
      userId: newcomer.sub,
      name: newcomer.name,
      color: expect.stringMatching(NOTE_COLOR_PATTERN),
      avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
    });

    owner.close();
    member.close();
  });
});

describe("member_left（退出の Realtime 反映）", () => {
  it("既存メンバー接続中に REST leave すると、他メンバー全員に member_left が届く", async () => {
    const { roomId, owner } = await setupRoom();

    // member が REST で退出
    const leaveRes = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/leave`,
      { method: "POST", headers: { Cookie: await sessionCookieFor(MEMBER) } },
    );
    expect(leaveRes.status).toBe(204);

    // owner には member_left が届く
    const toOwner = await expectType(owner, "member_left");
    expect(toOwner).toEqual({ type: "member_left", userId: MEMBER.sub });
    owner.close();
  });

  it("退出した本人の WS はサーバ側で close される", async () => {
    const { roomId, owner, member } = await setupRoom();

    // member が REST で退出
    await exports.default.fetch(`https://api.test/api/rooms/${roomId}/leave`, {
      method: "POST",
      headers: { Cookie: await sessionCookieFor(MEMBER) },
    });

    // member の WS はサーバ側で close される。readyState は WebSocket.CLOSED (3)。
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(member.ws.readyState).toBe(3); // CLOSED
    owner.close();
  });

  it("退出後に同ユーザが再 join すると、既存メンバーに member_joined が届く", async () => {
    // 退出 → 再 join のシナリオで、broadcast が正しく動くことを確認。
    // （member_left と member_joined が両方届くことで「リアルタイム反映が
    // 生きている」ことを示す）
    const { roomId, owner, member } = await setupRoom();
    const membersBeforeLeave = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/members`,
      { headers: { Cookie: await sessionCookieFor(OWNER) } },
    );
    expect(membersBeforeLeave.status).toBe(200);
    const beforeLeaveBody = (await membersBeforeLeave.json()) as {
      members: Array<{ userId: string; color: string }>;
    };
    const colorBeforeLeave = beforeLeaveBody.members.find(
      (memberInfo) => memberInfo.userId === MEMBER.sub,
    )?.color;
    expect(colorBeforeLeave).toEqual(expect.stringMatching(NOTE_COLOR_PATTERN));

    // member 退出
    await exports.default.fetch(`https://api.test/api/rooms/${roomId}/leave`, {
      method: "POST",
      headers: { Cookie: await sessionCookieFor(MEMBER) },
    });
    await expectType(owner, "member_left");
    member.close();

    // member 再 join
    const rejoin = await exports.default.fetch(
      "https://api.test/api/rooms/join",
      {
        method: "POST",
        headers: {
          Cookie: await sessionCookieFor(MEMBER),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code: await getInviteCode(roomId, OWNER) }),
      },
    );
    expect(rejoin.status).toBe(200);

    // owner に member_joined が届く
    const reJoined = await expectType(owner, "member_joined");
    expect(reJoined.member).toEqual({
      userId: MEMBER.sub,
      name: MEMBER.name,
      color: colorBeforeLeave,
      avatarId: expect.stringMatching(/^face-(0[1-9]|1[0-9]|20)$/),
    });
    owner.close();
  });
});

describe("start_phase / phase:updated（在籍メンバーが開始できる）", () => {
  it("ホストが start_phase を送ると、phase:updated が全員に届く", async () => {
    const { owner, member } = await setupRoom();

    send(owner, { type: "start_phase" });
    const toOwner = await expectType(owner, "phase:updated");
    const toMember = await expectType(member, "phase:updated");
    expect(toOwner.phase).toEqual(buildPhaseStep(1));
    expect(toMember.phase).toEqual(buildPhaseStep(1));

    owner.close();
    member.close();
  });

  it("非ホストが start_phase を送ると全員の進行状態が更新される", async () => {
    const { roomId, owner, member } = await setupRoom();

    send(member, { type: "start_phase" });
    expect(await expectType(member, "phase:updated")).toMatchObject({
      phase: buildPhaseStep(1),
    });

    await expectType(owner, "phase:updated");
    // APIでも開始済みの進行を確認する。
    const res = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}`,
      {
        headers: { Cookie: await sessionCookieFor(OWNER) },
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { phase: unknown };
    expect(body.phase).toEqual(buildPhaseStep(1));

    owner.close();
    member.close();
  });

  it("room_owner が NULL でも在籍メンバーは start_phase できる", async () => {
    const { roomId, inviteCode } = await createRoomAs(OWNER);
    await joinRoomAs(MEMBER, inviteCode);
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_owner SET host_id = NULL WHERE id = 1",
      );
    });

    const member = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(member, "snapshot");
    expect(snapshot).not.toHaveProperty("isHost");

    send(member, { type: "start_phase" });
    expect(await expectType(member, "phase:updated")).toMatchObject({
      phase: buildPhaseStep(1),
    });

    member.close();
  });

  it("room_owner が NULL でも非ホストは phase:next できない", async () => {
    const { roomId, inviteCode } = await createRoomAs(OWNER);
    await joinRoomAs(MEMBER, inviteCode);
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_owner SET host_id = NULL WHERE id = 1",
      );
      state.storage.sql.exec(
        "UPDATE room_state SET phase = 'phase1' WHERE id = 1",
      );
    });

    const member = await connectRoomAs(MEMBER, roomId);
    await expectType(member, "snapshot");

    send(member, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    const error = await expectType(member, "error");
    expect(error.code).toBe("forbidden");

    member.close();
  });

  it("ホスト列がNULLの既存ルームでも作成者は開始でき、列を更新しない", async () => {
    const { roomId } = await createRoomAs(OWNER);
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_owner SET host_id = NULL WHERE id = 1",
      );
    });

    const owner = await connectRoomAs(OWNER, roomId);
    const snapshot = await expectType(owner, "snapshot");
    expect(snapshot).not.toHaveProperty("isHost");
    expect(await storedHostId(roomId)).toBeNull();

    send(owner, { type: "start_phase" });
    const updated = await expectType(owner, "phase:updated");
    expect(updated.phase).toEqual(buildPhaseStep(1));

    owner.close();
  });

  it("ホスト列がNULLの既存ルームへ参加者が先に接続しても列を更新しない", async () => {
    const { roomId, inviteCode } = await createRoomAs(OWNER);
    await joinRoomAs(MEMBER, inviteCode);
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE room_owner SET host_id = NULL WHERE id = 1",
      );
    });

    const member = await connectRoomAs(MEMBER, roomId);
    const memberSnapshot = await expectType(member, "snapshot");
    expect(memberSnapshot).not.toHaveProperty("isHost");
    expect(await storedHostId(roomId)).toBeNull();

    const owner = await connectRoomAs(OWNER, roomId);
    const ownerSnapshot = await expectType(owner, "snapshot");
    expect(ownerSnapshot).not.toHaveProperty("isHost");

    member.close();
    owner.close();
  });

  it("start_phase 後の phase は永続化され、再接続後の /api/rooms/[id] でも Step 1-1 のまま", async () => {
    const { roomId, owner, member } = await setupRoom();

    send(owner, { type: "start_phase" });
    await expectType(owner, "phase:updated");
    await expectType(member, "phase:updated");
    owner.close();
    member.close();

    // 永続化されているか: 新規 WS 接続を開いて snapshot ではなく REST で phase を見る。
    const res = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}`,
      {
        headers: { Cookie: await sessionCookieFor(MEMBER) },
      },
    );
    const body = (await res.json()) as { phase: unknown };
    expect(body.phase).toEqual(buildPhaseStep(1));
  });
});

// テスト用ヘルパー: ルーム ID / 招待コードを info 経由で取る。
async function getInviteCode(
  roomId: string,
  asUser: TestUser,
): Promise<string> {
  const res = await exports.default.fetch(
    `https://api.test/api/rooms/${roomId}`,
    {
      headers: { Cookie: await sessionCookieFor(asUser) },
    },
  );
  expect(res.status).toBe(200);
  return ((await res.json()) as { inviteCode: string }).inviteCode;
}

describe("note:create", () => {
  it.each([1, 2, 3] as const)(
    "フェーズ%sの個人作業工程では操作ID付きで空のprivate付箋を1枚作成する",
    async (phase) => {
      const { roomId, owner, member } = await setupStartedRoom();
      await runInRoomDO(roomId, (instance) =>
        instance.setPhase(buildPhaseStep(1, phase), OWNER.sub),
      );
      const operationId = crypto.randomUUID();
      send(owner, { type: "note:create", operationId });
      expect(await expectType(owner, "note:inserted")).toMatchObject({
        operationId,
        note: { content: "", authorId: OWNER.sub, visibility: "private" },
      });
      owner.close();
      member.close();
    },
  );

  it("ロビーの作成を操作ID付きで拒否する", async () => {
    const { owner, member } = await setupRoom();
    const operationId = crypto.randomUUID();
    send(owner, { type: "note:create", operationId });
    expect(await expectType(owner, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    owner.close();
    member.close();
  });

  it("個人作業工程外の作成を操作ID付きで拒否し、付箋を保存しない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    await arrangeStep(owner, 2);
    const operationId = crypto.randomUUID();

    send(owner, { type: "note:create", operationId });
    const rejected = await expectType(owner, "error");
    expect(rejected).toMatchObject({ code: "forbidden", operationId });

    const reconnected = await connectRoomAs(OWNER, roomId);
    expect((await expectType(reconnected, "snapshot")).notes).toEqual([]);
    reconnected.close();
    owner.close();
    member.close();
  });

  it.each(["authorId", "roomId"])(
    "作成要求に %s を混入しても作成せず、接続は維持する",
    async (field) => {
      const { roomId, owner, member } = await setupStartedRoom();
      send(owner, {
        type: "note:create",
        operationId: crypto.randomUUID(),
        [field]: MEMBER.sub,
      });
      const rejected = await owner.next();
      expect(rejected).toMatchObject({
        type: "error",
        code: "invalid-message",
      });

      const reconnected = await connectRoomAs(OWNER, roomId);
      expect((await expectType(reconnected, "snapshot")).notes).toEqual([]);
      send(owner, { type: "note:create" });
      expect((await expectType(owner, "note:inserted")).note.authorId).toBe(
        OWNER.sub,
      );
      reconnected.close();
      owner.close();
      member.close();
    },
  );

  it("未認証・非メンバーは作成要求の送信経路へ接続できない", async () => {
    const { roomId } = await createRoomAs(OWNER);
    const unauthenticated = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/ws`,
      { headers: { Upgrade: "websocket" } },
    );
    expect(unauthenticated.status).toBe(401);
    const nonMember = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/ws`,
      {
        headers: {
          Upgrade: "websocket",
          Cookie: await sessionCookieFor(MEMBER),
        },
      },
    );
    expect(nonMember.status).toBe(404);
  });

  it("メンバーシップが失効した接続の作成は操作ID付きで拒否する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    await runInRoomDO(roomId, (_instance, state) => {
      state.storage.sql.exec(
        "DELETE FROM members WHERE user_id = ?1",
        MEMBER.sub,
      );
    });
    const operationId = crypto.randomUUID();
    send(member, { type: "note:create", operationId });
    expect(await expectType(member, "error")).toMatchObject({
      code: "forbidden",
      operationId,
    });
    const reconnected = await connectRoomAs(OWNER, roomId);
    expect((await expectType(reconnected, "snapshot")).notes).toEqual([]);
    reconnected.close();
    owner.close();
    member.close();
  });

  it("作成者の複数タブへ操作IDを返し、別タブの作成と区別し他者へ配信しない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const secondTab = await connectRoomAs(OWNER, roomId);
    const snapshot = await expectType(secondTab, "snapshot");
    expect(snapshot).toHaveProperty("noteCreateProtocolVersion", 1);
    const firstOperationId = crypto.randomUUID();
    const secondOperationId = crypto.randomUUID();

    send(secondTab, {
      type: "note:create",
      operationId: firstOperationId,
      content: "別タブの付箋",
    });
    const first = await expectType(owner, "note:inserted");
    expect(first).toHaveProperty("operationId", firstOperationId);
    expect(await expectType(secondTab, "note:inserted")).toEqual(first);
    send(owner, { type: "note:create", operationId: secondOperationId });
    const second = await expectType(owner, "note:inserted");
    expect(second).toHaveProperty("operationId", secondOperationId);
    expect(second.note.id).not.toBe(first.note.id);
    expect(second.note.content).toBe("");
    expect(await expectType(secondTab, "note:inserted")).toEqual(second);

    // member のキューに作成イベントが届いていれば、ここでは error を受け取れない。
    send(member, { type: "note:delete", noteId: first.note.id });
    expect((await expectType(member, "error")).code).toBe("forbidden");
    const reconnected = await connectRoomAs(MEMBER, roomId);
    expect((await expectType(reconnected, "snapshot")).notes).toEqual([]);
    reconnected.close();
    secondTab.close();
    owner.close();
    member.close();
  });

  it("作成者だけにprivate付箋を配信し、公開後に全メンバーへ配信する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();

    send(owner, { type: "note:create" });
    const toOwner = await expectType(owner, "note:inserted");

    expect(toOwner.note.authorId).toBe(OWNER.sub);
    expect(toOwner.note.visibility).toBe("private");
    expect(toOwner.note).not.toHaveProperty("roomId");
    expect(toOwner.note.content).toBe("");
    // 個人付箋は再接続時も作者だけに復元される。
    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const privateSnapshot = await expectType(reconnected, "snapshot");
    expect(privateSnapshot.notes).toEqual([]);
    reconnected.close();

    // 新規付箋の初期座標は非公開でもサーバーで保持する。
    expect(toOwner.note.x).toBeGreaterThanOrEqual(NOTE_SPAWN_X_MIN);
    expect(toOwner.note.x).toBeLessThanOrEqual(
      NOTE_SPAWN_X_MIN + NOTE_SPAWN_JITTER,
    );
    expect(toOwner.note.y).toBeGreaterThanOrEqual(NOTE_SPAWN_Y_MIN);
    expect(toOwner.note.y).toBeLessThanOrEqual(
      NOTE_SPAWN_Y_MIN + NOTE_SPAWN_JITTER,
    );

    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:publish",
      noteId: toOwner.note.id,
      x: 320,
      y: 240,
    });
    const publishedToOwner = await expectType(owner, "note:inserted");
    const memberAfterPublish = await connectRoomAs(MEMBER, roomId);
    const sharedSnapshot = await expectType(memberAfterPublish, "snapshot");
    expect(publishedToOwner.note.visibility).toBe("shared");
    expect(sharedSnapshot.notes).toMatchObject([
      { id: toOwner.note.id, x: 320, y: 240, visibility: "shared" },
    ]);

    owner.close();
    memberAfterPublish.close();
  });
});

describe("note:publish", () => {
  it("publish・実移動・再publishだけが単調増加順になり全員と再接続後に一致する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });

    member.close();
    const observer = await connectRoomAs(MEMBER, roomId);
    const initialSnapshot = await expectType(observer, "snapshot");
    const initialFirst = initialSnapshot.notes.find(
      (note) => note.id === firstNoteId,
    );
    const initialSecond = initialSnapshot.notes.find(
      (note) => note.id === secondNoteId,
    );
    expect(initialFirst?.stackOrder).toBeTypeOf("number");
    expect(initialSecond?.stackOrder).toBeGreaterThan(
      initialFirst?.stackOrder ?? -1,
    );

    send(owner, {
      type: "note:move",
      noteId: firstNoteId,
      x: 240,
      y: 260,
    });
    const movedToOwner = await expectType(owner, "note:updated");
    const movedToObserver = await expectType(observer, "note:updated");
    expect(movedToOwner.note.stackOrder).toBeGreaterThan(
      initialSecond?.stackOrder ?? -1,
    );
    expect(movedToObserver.note.stackOrder).toBe(movedToOwner.note.stackOrder);

    send(owner, {
      type: "note:move",
      noteId: firstNoteId,
      x: 240,
      y: 260,
    });
    const unchangedMove = await expectType(owner, "note:updated");
    await expectType(observer, "note:updated");
    expect(unchangedMove.note.stackOrder).toBe(movedToOwner.note.stackOrder);

    send(owner, {
      type: "note:update-content",
      noteId: firstNoteId,
      content: "順序を変えない編集",
    });
    const edited = await expectType(owner, "note:updated");
    await expectType(observer, "note:updated");
    expect(edited.note.stackOrder).toBe(movedToOwner.note.stackOrder);

    send(owner, { type: "note:unpublish", noteId: firstNoteId });
    await expectType(owner, "note:deleted");
    await expectType(owner, "note:inserted");
    await expectType(observer, "note:deleted");
    send(owner, {
      type: "note:publish",
      noteId: firstNoteId,
      x: 240,
      y: 260,
    });
    const republishedToOwner = await expectType(owner, "note:inserted");
    const republishedToObserver = await expectType(observer, "note:inserted");
    expect(republishedToOwner.note.stackOrder).toBeGreaterThan(
      movedToOwner.note.stackOrder,
    );
    expect(republishedToObserver.note.stackOrder).toBe(
      republishedToOwner.note.stackOrder,
    );

    observer.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(
      snapshot.notes.find((note) => note.id === firstNoteId)?.stackOrder,
    ).toBe(republishedToOwner.note.stackOrder);

    owner.close();
    reconnected.close();
  });

  it("最大順の付箋を削除しても publish と実移動の割当値を再利用しない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const deletedNoteId = await createNote({ owner, member });

    member.close();
    const observer = await connectRoomAs(MEMBER, roomId);
    const beforeDelete = await expectType(observer, "snapshot");
    const deletedStackOrder = beforeDelete.notes.find(
      ({ id }) => id === deletedNoteId,
    )?.stackOrder;
    expect(deletedStackOrder).toBeTypeOf("number");

    await arrangeStep(owner, 2);
    send(owner, { type: "note:unpublish", noteId: deletedNoteId });
    await expectType(owner, "note:deleted");
    await expectType(owner, "note:inserted");
    await expectType(observer, "note:deleted");
    await arrangeStep(owner, 1);
    send(owner, { type: "note:delete", noteId: deletedNoteId });
    await expectType(owner, "note:deleted");

    send(owner, { type: "note:create" });
    const drafted = await expectType(owner, "note:inserted");
    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:publish",
      noteId: drafted.note.id,
      x: 300,
      y: 300,
    });
    const published = await expectType(owner, "note:inserted");
    await expectType(observer, "note:inserted");
    expect(published.note.stackOrder).toBeGreaterThan(deletedStackOrder ?? -1);

    send(owner, {
      type: "note:move",
      noteId: firstNoteId,
      x: 400,
      y: 400,
    });
    const moved = await expectType(owner, "note:updated");
    await expectType(observer, "note:updated");
    expect(moved.note.stackOrder).toBeGreaterThan(published.note.stackOrder);

    owner.close();
    observer.close();
  });

  it("投票と投票シール操作では stackOrder を維持する", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    await arrangeStep(owner, 4);

    send(member, { type: "note:vote", noteId, kind: "objective" });
    const voted = await expectType(member, "note:updated");
    const stackOrder = voted.note.stackOrder;
    send(member, {
      type: "note:vote-sticker:add",
      noteId,
      stickerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      kind: "objective",
      x: 0.25,
      y: 0.75,
    });
    const stickerAdded = await expectType(member, "note:updated");
    expect(stickerAdded.note.stackOrder).toBe(stackOrder);

    send(member, {
      type: "note:vote-sticker:move",
      stickerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      noteId,
      x: 0.75,
      y: 0.25,
    });
    const stickerMoved = await expectType(member, "note:updated");
    expect(stickerMoved.note.stackOrder).toBe(stackOrder);

    send(member, {
      type: "note:vote-sticker:remove",
      stickerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    const stickerRemoved = await expectType(member, "note:updated");
    expect(stickerRemoved.note.stackOrder).toBe(stackOrder);

    owner.close();
    member.close();
  });

  it("Step 1-3 では公開済み付箋からグループを作成できる", async () => {
    const { owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });
    const groupId = "55555555-5555-4555-8555-555555555555";

    await arrangeStep(owner, 3);

    send(owner, {
      type: "group:create",
      group: {
        id: groupId,
        name: "既存グループ",
        noteIds: [firstNoteId, secondNoteId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    await expectType(owner, "group:updated");
    await expectType(member, "group:updated");

    owner.close();
    member.close();
  });

  it("作者以外は非公開付箋を公開・編集できない", async () => {
    const { owner, member } = await setupStartedRoom();
    send(owner, { type: "note:create" });
    const drafted = await expectType(owner, "note:inserted");

    send(member, {
      type: "note:publish",
      noteId: drafted.note.id,
      x: 100,
      y: 100,
    });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    send(member, {
      type: "note:update-content",
      noteId: drafted.note.id,
      content: "見えてはいけない更新",
    });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:publish",
      noteId: drafted.note.id,
      x: 100,
      y: 100,
    });
    const ownerMessage = await expectType(owner, "note:inserted");
    const memberMessage = await expectType(member, "note:inserted");
    expect(ownerMessage.note).toMatchObject({
      id: drafted.note.id,
      visibility: "shared",
    });
    expect(memberMessage.note).toMatchObject({
      id: drafted.note.id,
      visibility: "shared",
    });

    owner.close();
    member.close();
  });
});

describe("note:bring-to-front", () => {
  it("移動可能ステップでは共有付箋の順序を永続化し、全員へ配信する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });

    member.close();
    const observer = await connectRoomAs(MEMBER, roomId);
    const before = await expectType(observer, "snapshot");
    const secondStackOrder = before.notes.find(
      ({ id }) => id === secondNoteId,
    )?.stackOrder;

    send(owner, { type: "note:bring-to-front", noteId: firstNoteId });
    const toOwner = await expectType(owner, "note:updated");
    const toObserver = await expectType(observer, "note:updated");

    expect(toOwner.note).toMatchObject({
      id: firstNoteId,
      x: 100,
      y: 100,
    });
    expect(toOwner.note.stackOrder).toBeGreaterThan(secondStackOrder ?? -1);
    expect(toObserver.note.stackOrder).toBe(toOwner.note.stackOrder);

    observer.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const after = await expectType(reconnected, "snapshot");
    expect(after.notes.find(({ id }) => id === firstNoteId)?.stackOrder).toBe(
      toOwner.note.stackOrder,
    );

    owner.close();
    reconnected.close();
  });

  it("移動不可ステップでは付箋の順序を変更しない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    await createNote({ owner, member });

    member.close();
    const observer = await connectRoomAs(MEMBER, roomId);
    const before = await expectType(observer, "snapshot");
    const initialStackOrder = before.notes.find(
      ({ id }) => id === firstNoteId,
    )?.stackOrder;

    await arrangeStep(owner, 4);
    send(owner, { type: "note:bring-to-front", noteId: firstNoteId });
    expect(await expectType(owner, "error")).toMatchObject({
      code: "forbidden",
      message: expect.stringContaining("1-4 投票"),
    });

    observer.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const after = await expectType(reconnected, "snapshot");
    expect(after.notes.find(({ id }) => id === firstNoteId)?.stackOrder).toBe(
      initialStackOrder,
    );

    owner.close();
    reconnected.close();
  });

  it("private 付箋は作者からの操作でも拒否する", async () => {
    const { owner, member } = await setupStartedRoom();
    send(owner, { type: "note:create" });
    const drafted = await expectType(owner, "note:inserted");

    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:bring-to-front",
      noteId: drafted.note.id,
    });

    expect(await expectType(owner, "error")).toMatchObject({
      code: "forbidden",
    });

    owner.close();
    member.close();
  });
});

describe("note:unpublish", () => {
  it("指定位置へ戻したマイ付箋の順序を再接続後も維持する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const privateIds: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      send(owner, { type: "note:create", content: `private-${index}` });
      privateIds.push((await expectType(owner, "note:inserted")).note.id);
    }
    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:publish",
      noteId: privateIds[1],
      x: 100,
      y: 100,
    });
    await expectType(owner, "note:inserted");
    await expectType(member, "note:inserted");

    send(owner, {
      type: "note:unpublish",
      noteId: privateIds[1],
      privateIndex: 0,
    });
    await expectType(owner, "note:deleted");
    await expectType(member, "note:deleted");
    const reorderMessages = [
      await owner.next(),
      await owner.next(),
      await owner.next(),
    ];
    expect(reorderMessages.map((message) => message.type)).toEqual([
      "note:updated",
      "note:updated",
      "note:inserted",
    ]);

    owner.close();
    const reconnected = await connectRoomAs(OWNER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(
      snapshot.notes
        .filter((note) => note.visibility === "private")
        .map((note) => note.id),
    ).toEqual([privateIds[1], privateIds[0], privateIds[2]]);

    member.close();
    reconnected.close();
  });

  it("作者がshared付箋をprivateへ戻すと、他メンバーには削除だけが届く", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    send(owner, { type: "note:unpublish", noteId });
    expect((await expectType(owner, "note:deleted")).noteId).toBe(noteId);
    expect((await expectType(member, "note:deleted")).noteId).toBe(noteId);
    const ownerPrivate = await expectType(owner, "note:inserted");
    expect(ownerPrivate.note).toMatchObject({
      id: noteId,
      visibility: "private",
    });

    send(member, { type: "note:unpublish", noteId });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    owner.close();
    member.close();
  });

  it("共有グループから非公開へ戻した付箋は、他メンバーの再接続snapshotに残らない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });

    await arrangeStep(owner, 3);

    send(owner, {
      type: "group:create",
      group: {
        id: "55555555-5555-4555-8555-555555555555",
        name: "共有グループ",
        noteIds: [firstNoteId, secondNoteId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    await expectType(owner, "group:updated");
    await expectType(member, "group:updated");

    await arrangeStep(owner, 2);
    send(owner, { type: "note:unpublish", noteId: firstNoteId });
    await expectType(owner, "note:deleted");
    expect(await expectType(owner, "group:deleted")).toMatchObject({
      groupId: "55555555-5555-4555-8555-555555555555",
      groupRevision: expect.any(Number),
    });
    const revision = await expectType(owner, "group:revision");
    expect(revision.groupRevision).toEqual(expect.any(Number));
    await expectType(owner, "note:inserted");
    await expectType(member, "note:deleted");
    expect(await expectType(member, "group:deleted")).toMatchObject({
      groupId: "55555555-5555-4555-8555-555555555555",
      groupRevision: expect.any(Number),
    });
    expect(await expectType(member, "group:revision")).toEqual(revision);

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.groups).toEqual([]);

    owner.close();
    reconnected.close();
  });
});

describe("private note の永続化", () => {
  it("他メンバーは非公開付箋へ投票できない", async () => {
    const { owner, member } = await setupStartedRoom();
    send(owner, { type: "note:create" });
    const drafted = await expectType(owner, "note:inserted");

    await arrangeStep(owner, 4);

    send(member, {
      type: "note:vote",
      noteId: drafted.note.id,
      kind: "objective",
    });

    expect((await expectType(member, "error")).code).toBe("forbidden");

    owner.close();
    member.close();
  });

  it("作者だけが更新・削除でき、再接続後にも更新内容が復元される", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    send(owner, { type: "note:create" });
    const drafted = await expectType(owner, "note:inserted");

    send(owner, {
      type: "note:update-content",
      noteId: drafted.note.id,
      content: "再接続後も残る下書き",
    });
    const updated = await expectType(owner, "note:updated");
    expect(updated.note).toMatchObject({
      id: drafted.note.id,
      content: "再接続後も残る下書き",
      visibility: "private",
    });

    owner.close();
    const reconnected = await connectRoomAs(OWNER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.notes).toMatchObject([
      {
        id: drafted.note.id,
        content: "再接続後も残る下書き",
        visibility: "private",
      },
    ]);

    send(reconnected, { type: "note:delete", noteId: drafted.note.id });
    expect((await expectType(reconnected, "note:deleted")).noteId).toBe(
      drafted.note.id,
    );

    member.close();
    const memberAfterDelete = await connectRoomAs(MEMBER, roomId);
    expect((await expectType(memberAfterDelete, "snapshot")).notes).toEqual([]);

    reconnected.close();
    memberAfterDelete.close();
  });
});

describe("note:update-content / note:move（pgTAP: メンバーの共同編集）", () => {
  it("本流の共有した付箋は author だけが content を更新でき、ほかのメンバーは直せない", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    // 共有付箋の書き換えは Step 1-2（共有する）の仕様。個人執筆ステップでは
    // 共有付箋は凍結されるため、ここでは 1-2 で検証する。
    await arrangeStep(owner, 2);

    send(member, {
      type: "note:update-content",
      noteId,
      content: "member が編集",
    });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    send(owner, {
      type: "note:update-content",
      noteId,
      content: "owner が編集",
    });
    const toMember = await expectType(member, "note:updated");
    expect(toMember.note.content).toBe("owner が編集");
    expect(toMember.note.authorId).toBe(OWNER.sub);

    owner.close();
    member.close();
  });

  it("note:move で位置が確定し、全員に note:updated が届く", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 2);

    send(member, { type: "note:move", noteId, x: 123, y: 456 });
    const toOwner = await expectType(owner, "note:updated");
    const toMember = await expectType(member, "note:updated");

    expect(toOwner.note).toMatchObject({ id: noteId, x: 123, y: 456 });
    expect(toMember.note).toMatchObject({ id: noteId, x: 123, y: 456 });

    owner.close();
    member.close();
  });

  it("note:move は旧ボード範囲外の負座標も保存・配信する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 2);

    send(member, { type: "note:move", noteId, x: -4_000, y: 3_000 });
    const toOwner = await expectType(owner, "note:updated");
    const toMember = await expectType(member, "note:updated");

    expect(toOwner.note).toMatchObject({ id: noteId, x: -4_000, y: 3_000 });
    expect(toMember.note).toMatchObject({ id: noteId, x: -4_000, y: 3_000 });

    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.notes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: noteId, x: -4_000, y: 3_000 }),
      ]),
    );

    owner.close();
    member.close();
    reconnected.close();
  });

  it("存在しない付箋の更新は not-found エラーになる", async () => {
    const { owner, member } = await setupStartedRoom();

    send(owner, {
      type: "note:update-content",
      noteId: "99999999-9999-4999-8999-999999999999",
      content: "ghost",
    });
    const error = await expectType(owner, "error");
    expect(error.code).toBe("not-found");

    owner.close();
    member.close();
  });
});

async function completeMemberObjectiveVotes(
  roomId: string,
  noteId: string,
): Promise<void> {
  await runInRoomDO(roomId, (_room, state) => {
    // 投票の秘匿性と結果復元を検証する。参加者は主観1票に加え客観3票を使い切る。
    const count = Number(
      state.storage.sql
        .exec(
          "SELECT COUNT(*) AS count FROM note_vote_stickers WHERE user_id=? AND kind='objective'",
          MEMBER.sub,
        )
        .one().count,
    );
    for (let i = count; i < 3; i++)
      state.storage.sql.exec(
        "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,'objective',0.2,0.3,'now')",
        crypto.randomUUID(),
        noteId,
        MEMBER.sub,
      );
  });
}

async function completeOwnerVotes(roomId: string): Promise<void> {
  await runInRoomDO(roomId, (_room, state) => {
    const noteId = crypto.randomUUID();
    state.storage.sql.exec(
      "INSERT INTO notes(id,author_id,content,visibility,color,x,y,phase,created_at,updated_at) VALUES(?,?,'別の候補','shared','yellow',0,0,1,'now','now')",
      noteId,
      OWNER.sub,
    );
    for (const kind of ["subjective", "objective"] as const)
      for (let i = 0; i < (kind === "subjective" ? 1 : 3); i++)
        state.storage.sql.exec(
          "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,?,0.2,0.3,'now')",
          crypto.randomUUID(),
          noteId,
          OWNER.sub,
          kind,
        );
  });
}

describe("note:vote（課題ドット投票）", () => {
  it("Step 1-5 へ接続を維持したまま進むと、全参加者の集計を復元する", async () => {
    const { owner, member, roomId } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);
    send(member, { type: "note:vote", noteId, kind: "subjective" });
    await expectType(member, "note:updated");

    await completeMemberObjectiveVotes(roomId, noteId);
    await completeOwnerVotes(roomId);
    await endTimerForTest(roomId);
    send(owner, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });

    const ownerSnapshot = await expectType(owner, "snapshot");
    const memberSnapshot = await expectType(member, "snapshot");
    expect(ownerSnapshot.phase).toEqual(buildPhaseStep(5));
    expect(memberSnapshot.phase).toEqual(buildPhaseStep(5));

    const ownerNote = ownerSnapshot.notes.find((note) => note.id === noteId);
    expect(ownerNote?.dotVotes.subjective).toEqual({
      count: 1,
      votedByMe: false,
      ownCount: 0,
    });

    const memberNote = memberSnapshot.notes.find((note) => note.id === noteId);
    expect(memberNote?.dotVotes.subjective).toEqual({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });

    expect((await expectType(owner, "phase:updated")).phase).toEqual(
      buildPhaseStep(5),
    );
    expect((await expectType(member, "phase:updated")).phase).toEqual(
      buildPhaseStep(5),
    );

    owner.close();
    member.close();
  });

  it("投票ステップでは本人だけが投票状態を受け取り、他人は投票を観測できない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);
    send(member, { type: "note:vote", noteId, kind: "subjective" });

    const voterUpdate = await expectType(member, "note:updated");
    expect(voterUpdate.note.dotVotes.subjective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });
    expect(voterUpdate.note.dotVotes.subjective).not.toHaveProperty("count");
    expect(voterUpdate.note.dotVotes.objective).not.toHaveProperty("count");

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const hiddenSnapshot = await expectType(reconnected, "snapshot");
    const hiddenNote = hiddenSnapshot.notes.find((note) => note.id === noteId);
    expect(hiddenNote?.dotVotes.subjective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });
    expect(hiddenNote?.dotVotes.subjective).not.toHaveProperty("count");
    expect(hiddenNote?.dotVotes.objective).not.toHaveProperty("count");

    // 投票イベントが owner に届いていれば、ここで snapshot ではなく
    // note:updated を受け取るため失敗する。
    await completeMemberObjectiveVotes(roomId, noteId);
    await completeOwnerVotes(roomId);
    await endTimerForTest(roomId);
    send(owner, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    const ownerResult = await expectType(owner, "snapshot");
    const memberResult = await expectType(reconnected, "snapshot");
    expect(
      ownerResult.notes.find((note) => note.id === noteId)?.dotVotes.subjective,
    ).toMatchObject({
      count: 1,
      votedByMe: false,
      ownCount: 0,
    });
    expect(
      memberResult.notes.find((note) => note.id === noteId)?.dotVotes
        .subjective,
    ).toMatchObject({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });

    await expectType(owner, "phase:updated");
    await expectType(reconnected, "phase:updated");
    reconnected.close();
    owner.close();
  });

  it("全票使用時だけ完了状態を全員へ配信し、取り消しで未完了へ戻す", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);
    send(member, { type: "note:vote", noteId, kind: "subjective" });
    await expectType(member, "note:updated");
    for (let count = 0; count < 3; count++) {
      send(member, { type: "note:vote", noteId, kind: "objective" });
      await expectType(member, "note:updated");
    }

    const toMember = await expectType(member, "member_vote_status");
    const toOwner = await expectType(owner, "member_vote_status");
    expect(toMember).toEqual({
      type: "member_vote_status",
      userId: MEMBER.sub,
      isComplete: true,
    });
    expect(toOwner).toEqual(toMember);

    send(member, { type: "note:vote-remove", noteId, kind: "objective" });
    await expectType(member, "note:updated");
    expect(await expectType(member, "member_vote_status")).toEqual({
      type: "member_vote_status",
      userId: MEMBER.sub,
      isComplete: false,
    });
    expect(await expectType(owner, "member_vote_status")).toEqual({
      type: "member_vote_status",
      userId: MEMBER.sub,
      isComplete: false,
    });

    for (const kind of ["objective"] as const) {
      send(member, { type: "note:vote", noteId, kind });
      await expectType(member, "note:updated");
    }
    expect(await expectType(member, "member_vote_status")).toMatchObject({
      userId: MEMBER.sub,
      isComplete: true,
    });
    await expectType(owner, "member_vote_status");

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.completedVoterIds).toEqual([MEMBER.sub]);

    await completeOwnerVotes(roomId);
    await endTimerForTest(roomId);
    send(owner, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    const resultSnapshot = await expectType(owner, "snapshot");
    expect(resultSnapshot.completedVoterIds).toEqual([]);
    expect((await expectType(owner, "phase:updated")).phase).toEqual(
      buildPhaseStep(5),
    );

    reconnected.close();
    owner.close();
  });

  it("同じメンバーの複数接続にも完了状態を同期し、再接続 snapshot で復元する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    const secondTab = await connectRoomAs(MEMBER, roomId);
    const secondTabSnapshot = await expectType(secondTab, "snapshot");
    expect(secondTabSnapshot.completedVoterIds).toEqual([]);

    await arrangeStep(owner, 4);
    const vote = async (kind: "subjective" | "objective") => {
      send(member, { type: "note:vote", noteId, kind });
      await expectType(member, "note:updated");
      await expectType(secondTab, "note:updated");
    };

    await vote("subjective");
    await vote("objective");
    await vote("objective");
    await vote("objective");

    const completion = await Promise.all([
      expectType(member, "member_vote_status"),
      expectType(secondTab, "member_vote_status"),
      expectType(owner, "member_vote_status"),
    ]);
    expect(completion).toEqual([
      { type: "member_vote_status", userId: MEMBER.sub, isComplete: true },
      { type: "member_vote_status", userId: MEMBER.sub, isComplete: true },
      { type: "member_vote_status", userId: MEMBER.sub, isComplete: true },
    ]);

    send(member, { type: "note:vote-remove", noteId, kind: "objective" });
    await expectType(member, "note:updated");
    await expectType(secondTab, "note:updated");
    const incomplete = await Promise.all([
      expectType(member, "member_vote_status"),
      expectType(secondTab, "member_vote_status"),
      expectType(owner, "member_vote_status"),
    ]);
    expect(incomplete.every((message) => message.isComplete === false)).toBe(
      true,
    );

    secondTab.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.completedVoterIds).toEqual([]);

    reconnected.close();
    member.close();
    owner.close();
  });

  it("未認証・非メンバーは投票完了状態の配信経路へ接続できない", async () => {
    const { roomId } = await createRoomAs(OWNER);
    const unauthenticated = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/ws`,
      { headers: { Upgrade: "websocket" } },
    );
    expect(unauthenticated.status).toBe(401);

    const outsider: TestUser = {
      sub: "77777777-7777-4777-8777-777777777777",
      email: "outsider@example.test",
      name: "Outsider",
    };
    const nonMember = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/ws`,
      {
        headers: {
          Upgrade: "websocket",
          Cookie: await sessionCookieFor(outsider),
        },
      },
    );
    expect(nonMember.status).toBe(404);
  });

  it("vote-reset と投票シール削除でも完了状態を未完了へ戻す", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    await arrangeStep(owner, 4);

    const vote = async (kind: "subjective" | "objective") => {
      send(member, { type: "note:vote", noteId, kind });
      await expectType(member, "note:updated");
    };
    await vote("subjective");
    await vote("objective");
    await vote("objective");
    await vote("objective");
    expect((await expectType(member, "member_vote_status")).isComplete).toBe(
      true,
    );
    await expectType(owner, "member_vote_status");

    send(member, { type: "note:vote-reset", noteId, kind: "objective" });
    await expectType(member, "note:updated");
    expect((await expectType(member, "member_vote_status")).isComplete).toBe(
      false,
    );
    expect((await expectType(owner, "member_vote_status")).isComplete).toBe(
      false,
    );

    send(member, { type: "note:vote-reset", noteId, kind: "subjective" });
    await expectType(member, "note:updated");

    const addSticker = async (kind: "subjective" | "objective") => {
      const stickerId = crypto.randomUUID();
      send(member, {
        type: "note:vote-sticker:add",
        noteId,
        stickerId,
        kind,
        x: 0.5,
        y: 0.5,
      });
      await expectType(member, "note:updated");
      return stickerId;
    };
    await addSticker("subjective");
    const objectiveStickerIds = await Promise.all([
      addSticker("objective"),
      addSticker("objective"),
      addSticker("objective"),
    ]);
    expect((await expectType(member, "member_vote_status")).isComplete).toBe(
      true,
    );
    await expectType(owner, "member_vote_status");

    send(member, {
      type: "note:vote-sticker:remove",
      stickerId: objectiveStickerIds[0],
    });
    await expectType(member, "note:updated");
    expect((await expectType(member, "member_vote_status")).isComplete).toBe(
      false,
    );
    expect((await expectType(owner, "member_vote_status")).isComplete).toBe(
      false,
    );

    member.close();
    owner.close();
  });

  it("Step 2-3 の note:updated と再接続 snapshot では他人の票を送らない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = "33333333-3333-4333-8333-333333333333";

    await runInRoomDO(roomId, async (instance, state) => {
      await instance.setPhase(buildPhaseStep(3, 2), OWNER.sub);
      const now = new Date().toISOString();
      state.storage.sql.exec(
        `INSERT INTO notes
           (id, author_id, content, visibility, color, x, y, created_at, updated_at, phase)
         VALUES (?1, ?2, '問い', 'shared', 'yellow', 0, 0, ?3, ?3, 2)`,
        noteId,
        OWNER.sub,
        now,
      );
    });

    send(member, { type: "note:vote", noteId, kind: "subjective" });
    const toMember = await expectType(member, "note:updated");

    expect(toMember.note.dotVotes.subjective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });
    expect(toMember.note.dotVotes.subjective).not.toHaveProperty("count");
    expect(toMember.note.dotVotes.objective).not.toHaveProperty("count");
    expect(
      await Promise.race([
        owner.next(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
      ]),
    ).toBeNull();

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.phase).toEqual(buildPhaseStep(3, 2));
    const snapshotNote = snapshot.notes.find((note) => note.id === noteId);
    expect(snapshotNote?.dotVotes.subjective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });
    expect(snapshotNote?.dotVotes.subjective).not.toHaveProperty("count");
    expect(snapshotNote?.dotVotes.objective).not.toHaveProperty("count");

    reconnected.close();
    owner.close();
  });

  it("主観ドットは1票まで投票でき、投票中は総数を除いて全員へ届く", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);

    send(member, { type: "note:vote", noteId, kind: "subjective" });
    const toMember = await expectType(member, "note:updated");

    expect(toMember.note.dotVotes.subjective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });

    owner.close();
    member.close();
  });

  it("投票済みの主観ドットを再度押すと取り消せる", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);

    send(member, { type: "note:vote", noteId, kind: "subjective" });
    await expectType(member, "note:updated");

    send(member, { type: "note:vote", noteId, kind: "subjective" });
    const toMember = await expectType(member, "note:updated");

    expect(toMember.note.dotVotes.subjective).toMatchObject({
      votedByMe: false,
      ownCount: 0,
    });
    expect(toMember.note.dotVotes.subjective).not.toHaveProperty("count");

    owner.close();
    member.close();
  });

  it("主観ドットの2票目は forbidden で拒否される", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);

    send(member, {
      type: "note:vote",
      noteId: firstNoteId,
      kind: "subjective",
    });
    await expectType(member, "note:updated");

    send(member, {
      type: "note:vote",
      noteId: secondNoteId,
      kind: "subjective",
    });
    const error = await expectType(member, "error");
    expect(error.code).toBe("forbidden");

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(
      snapshot.notes.filter((note) => note.dotVotes.subjective.votedByMe),
    ).toHaveLength(1);

    reconnected.close();
    owner.close();
  });

  it("客観ドットは3票まで投票でき、4票目は forbidden で拒否される", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      noteIds.push(await createNote({ owner, member }));
    }

    await arrangeStep(owner, 4);

    for (const noteId of noteIds.slice(0, 3)) {
      send(member, { type: "note:vote", noteId, kind: "objective" });
      await expectType(member, "note:updated");
    }

    const operationId = "55555555-5555-4555-8555-555555555555";
    send(member, {
      type: "note:vote",
      noteId: noteIds[3] ?? "",
      kind: "objective",
      operationId,
    });
    const error = await expectType(member, "error");
    expect(error.code).toBe("forbidden");
    expect(error.operationId).toBe(operationId);

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(
      snapshot.notes.filter((note) => note.dotVotes.objective.votedByMe),
    ).toHaveLength(3);

    reconnected.close();
    owner.close();
  });

  it("参加者ごとに客観ドットを3票ずつ投票できる", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);

    for (const voter of [owner, member]) {
      for (let count = 0; count < 3; count++) {
        send(voter, { type: "note:vote", noteId, kind: "objective" });
        await expectType(voter, "note:updated");
      }
    }

    send(owner, { type: "note:vote", noteId, kind: "objective" });
    expect((await expectType(owner, "error")).code).toBe("forbidden");
    send(member, { type: "note:vote", noteId, kind: "objective" });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    owner.close();
    member.close();
  });

  it("客観ドットは同じ付箋に残り数まで積める", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);

    for (const expected of [1, 2, 3]) {
      send(member, { type: "note:vote", noteId, kind: "objective" });
      const toMember = await expectType(member, "note:updated");

      expect(toMember.note.dotVotes.objective).toEqual({
        votedByMe: true,
        ownCount: expected,
      });
      expect(toMember.note.dotVotes.objective).not.toHaveProperty("count");
    }

    send(member, { type: "note:vote", noteId, kind: "objective" });
    const error = await expectType(member, "error");
    expect(error.code).toBe("forbidden");

    owner.close();
    member.close();
  });

  it("客観ドットはリセットで同じ付箋上の自分の票を0に戻せる", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);

    for (let i = 0; i < 2; i++) {
      send(member, { type: "note:vote", noteId, kind: "objective" });
      await expectType(member, "note:updated");
    }

    send(member, { type: "note:vote-reset", noteId, kind: "objective" });
    const toMember = await expectType(member, "note:updated");

    expect(toMember.note.dotVotes.objective).toEqual({
      votedByMe: false,
      ownCount: 0,
    });
    expect(toMember.note.dotVotes.objective).not.toHaveProperty("count");

    owner.close();
    member.close();
  });

  it("客観ドットは自分の票だけを1票ずつ取り消せ、操作IDで確定を対応付ける", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    const addOperationId = "33333333-3333-4333-8333-333333333333";
    const removeOperationId = "44444444-4444-4444-8444-444444444444";

    await arrangeStep(owner, 4);
    send(member, {
      type: "note:vote",
      noteId,
      kind: "objective",
      operationId: addOperationId,
    });
    const added = await expectType(member, "note:updated");
    expect(added.operationId).toBe(addOperationId);

    send(member, {
      type: "note:vote-remove",
      noteId,
      kind: "objective",
      operationId: removeOperationId,
    });
    const removed = await expectType(member, "note:updated");
    expect(removed.operationId).toBe(removeOperationId);
    expect(removed.note.dotVotes.objective).toEqual({
      votedByMe: false,
      ownCount: 0,
    });

    owner.close();
    member.close();
  });

  it("座標を持たない note:vote で貼ったイチオシ！は、需要ありそう3票のどれよりも左に置く", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);
    send(member, { type: "note:vote", noteId, kind: "subjective" });
    await expectType(member, "note:updated");
    let latest: Extract<ServerMessage, { type: "note:updated" }> | null = null;
    for (let count = 0; count < 3; count++) {
      send(member, { type: "note:vote", noteId, kind: "objective" });
      latest = await expectType(member, "note:updated");
    }

    const stickers = latest?.note.dotVoteStickers ?? [];
    const subjective = stickers.filter((s) => s.kind === "subjective");
    const objective = stickers.filter((s) => s.kind === "objective");
    expect(subjective).toHaveLength(1);
    expect(objective).toHaveLength(3);
    for (const sticker of objective) {
      expect(subjective[0]?.x).toBeLessThan(sticker.x);
    }

    owner.close();
    member.close();
  });

  it("シールを付箋上へドロップすると、投票中は本人だけに座標を示し、結果では従来集計へ反映する", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    const stickerId = "33333333-3333-4333-8333-333333333333";
    const operationId = "44444444-4444-4444-8444-444444444444";

    await arrangeStep(owner, 4);
    send(member, {
      type: "note:vote-sticker:add",
      noteId,
      stickerId,
      kind: "objective",
      x: 0.25,
      y: 0.75,
      operationId,
    });
    const duringVoting = await expectType(member, "note:updated");

    expect(duringVoting.operationId).toBe(operationId);
    expect(duringVoting.note.dotVotes.objective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });
    expect(duringVoting.note.dotVoteStickers).toEqual([
      { id: stickerId, kind: "objective", x: 0.25, y: 0.75 },
    ]);

    await arrangeStep(owner, 5);
    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const result = await expectType(reconnected, "snapshot");
    const resultNote = result.notes.find((note) => note.id === noteId);

    expect(resultNote?.dotVotes.objective.count).toBe(1);
    expect(resultNote?.dotVoteStickers).toEqual([
      { id: stickerId, kind: "objective", x: 0.25, y: 0.75 },
    ]);

    reconnected.close();
    owner.close();
  });

  it("シールでもイチオシ！の2枚目と3票のシールの4枚目は新しいIDなら forbidden で拒否し、票を増やさない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });

    await arrangeStep(owner, 4);
    const placements = [
      { noteId: firstNoteId, kind: "subjective" },
      { noteId: firstNoteId, kind: "objective" },
      { noteId: secondNoteId, kind: "objective" },
      { noteId: secondNoteId, kind: "objective" },
    ] as const;
    for (const [index, placement] of placements.entries()) {
      send(member, {
        type: "note:vote-sticker:add",
        noteId: placement.noteId,
        stickerId: `e${index}111111-1111-4111-8111-111111111111`,
        kind: placement.kind,
        x: 0.5,
        y: 0.5,
      });
      await expectType(member, "note:updated");
    }
    await expectType(member, "member_vote_status");

    const rejected = [
      {
        kind: "subjective",
        stickerId: "f1111111-1111-4111-8111-111111111111",
        operationId: "f2222222-2222-4222-8222-222222222222",
      },
      {
        kind: "objective",
        stickerId: "f3333333-3333-4333-8333-333333333333",
        operationId: "f4444444-4444-4444-8444-444444444444",
      },
    ] as const;
    for (const sticker of rejected) {
      send(member, {
        type: "note:vote-sticker:add",
        noteId: secondNoteId,
        stickerId: sticker.stickerId,
        kind: sticker.kind,
        x: 0.2,
        y: 0.2,
        operationId: sticker.operationId,
      });
      const error = await expectType(member, "error");
      expect(error.code).toBe("forbidden");
      expect(error.operationId).toBe(sticker.operationId);
      expect(error.message).toBe("投票上限を超えています。");
    }

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    const stickers = snapshot.notes.flatMap((note) => note.dotVoteStickers);
    expect(
      stickers.filter((sticker) => sticker.kind === "subjective"),
    ).toHaveLength(1);
    expect(
      stickers.filter((sticker) => sticker.kind === "objective"),
    ).toHaveLength(3);

    reconnected.close();
    owner.close();
  });

  it("投票上限後も同じシールIDの再送は既存状態を返す", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    const stickers = [
      {
        stickerId: "a1111111-1111-4111-8111-111111111111",
        operationId: "a2222222-2222-4222-8222-222222222222",
        x: 0.2,
      },
      {
        stickerId: "b1111111-1111-4111-8111-111111111111",
        operationId: "b2222222-2222-4222-8222-222222222222",
        x: 0.5,
      },
      {
        stickerId: "c1111111-1111-4111-8111-111111111111",
        operationId: "c2222222-2222-4222-8222-222222222222",
        x: 0.8,
      },
    ];

    await arrangeStep(owner, 4);
    for (const sticker of stickers) {
      send(member, {
        type: "note:vote-sticker:add",
        noteId,
        stickerId: sticker.stickerId,
        kind: "objective",
        x: sticker.x,
        y: 0.5,
        operationId: sticker.operationId,
      });
      await expectType(member, "note:updated");
    }

    const retried = stickers[2];
    if (!retried) throw new Error("再送対象のシールがありません。");
    const retryOperationId = "d2222222-2222-4222-8222-222222222222";
    send(member, {
      type: "note:vote-sticker:add",
      noteId,
      stickerId: retried.stickerId,
      kind: "objective",
      x: retried.x,
      y: 0.5,
      operationId: retryOperationId,
    });
    const response = await expectType(member, "note:updated");

    expect(response.operationId).toBe(retryOperationId);
    expect(response.note.dotVotes.objective).toEqual({
      votedByMe: true,
      ownCount: 3,
    });
    expect(response.note.dotVoteStickers).toHaveLength(3);

    owner.close();
    member.close();
  });

  it("投票中のシールは投票者本人のスナップショットだけに含める", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    const stickerId = "d1111111-1111-4111-8111-111111111111";

    await arrangeStep(owner, 4);
    send(owner, {
      type: "note:vote-sticker:add",
      noteId,
      stickerId,
      kind: "subjective",
      x: 0.25,
      y: 0.75,
    });
    await expectType(owner, "note:updated");

    owner.close();
    member.close();
    const ownerReconnected = await connectRoomAs(OWNER, roomId);
    const memberReconnected = await connectRoomAs(MEMBER, roomId);
    const ownerSnapshot = await expectType(ownerReconnected, "snapshot");
    const memberSnapshot = await expectType(memberReconnected, "snapshot");

    expect(
      ownerSnapshot.notes.find((note) => note.id === noteId)?.dotVoteStickers,
    ).toEqual([{ id: stickerId, kind: "subjective", x: 0.25, y: 0.75 }]);
    expect(
      memberSnapshot.notes.find((note) => note.id === noteId)?.dotVoteStickers,
    ).toEqual([]);

    ownerReconnected.close();
    memberReconnected.close();
  });

  it("投票終了後のシール削除は forbidden で拒否され、保存状態を変えない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });
    const stickerId = "f1111111-1111-4111-8111-111111111111";
    const addOperationId = "f2222222-2222-4222-8222-222222222222";
    const removeOperationId = "f3333333-3333-4333-8333-333333333333";

    await arrangeStep(owner, 4);
    send(owner, {
      type: "note:vote-sticker:add",
      noteId,
      stickerId,
      kind: "objective",
      x: 0.25,
      y: 0.75,
      operationId: addOperationId,
    });
    await expectType(owner, "note:updated");

    await arrangeStep(owner, 5);
    send(owner, {
      type: "note:vote-sticker:remove",
      stickerId,
      operationId: removeOperationId,
    });
    const error = await expectType(owner, "error");
    expect(error).toMatchObject({
      code: "forbidden",
      operationId: removeOperationId,
    });

    const rows = await runInRoomDO(roomId, (_instance, state) =>
      state.storage.sql
        .exec(
          "SELECT note_id, user_id, kind, x, y FROM note_vote_stickers WHERE id = ?1",
          stickerId,
        )
        .toArray(),
    );
    expect(rows).toEqual([
      {
        note_id: noteId,
        user_id: OWNER.sub,
        kind: "objective",
        x: 0.25,
        y: 0.75,
      },
    ]);

    owner.close();
    member.close();
  });

  it("他メンバーのシールは移動も削除もできず、保存状態は変わらない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const sourceNoteId = await createNote({ owner, member });
    const targetNoteId = await createNote({ owner, member });
    const stickerId = "e1111111-1111-4111-8111-111111111111";

    await arrangeStep(owner, 4);
    send(owner, {
      type: "note:vote-sticker:add",
      noteId: sourceNoteId,
      stickerId,
      kind: "objective",
      x: 0.2,
      y: 0.3,
    });
    await expectType(owner, "note:updated");

    send(member, {
      type: "note:vote-sticker:move",
      stickerId,
      noteId: targetNoteId,
      x: 0.8,
      y: 0.9,
    });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    send(member, { type: "note:vote-sticker:remove", stickerId });
    expect((await expectType(member, "error")).code).toBe("forbidden");

    const rows = await runInRoomDO(roomId, (_instance, state) =>
      state.storage.sql
        .exec(
          `SELECT note_id, user_id, kind, x, y
           FROM note_vote_stickers WHERE id = ?1`,
          stickerId,
        )
        .toArray(),
    );
    expect(rows).toEqual([
      {
        note_id: sourceNoteId,
        user_id: OWNER.sub,
        kind: "objective",
        x: 0.2,
        y: 0.3,
      },
    ]);

    owner.close();
    member.close();
  });

  it("投票中は自分のシールを別の付箋へ移動し、個別に削除できる", async () => {
    const { owner, member } = await setupStartedRoom();
    const sourceNoteId = await createNote({ owner, member });
    const targetNoteId = await createNote({ owner, member });
    const stickerId = "55555555-5555-4555-8555-555555555555";
    const addOperationId = "66666666-6666-4666-8666-666666666666";
    const moveOperationId = "77777777-7777-4777-8777-777777777777";
    const removeOperationId = "88888888-8888-4888-8888-888888888888";

    await arrangeStep(owner, 4);
    send(member, {
      type: "note:vote-sticker:add",
      noteId: sourceNoteId,
      stickerId,
      kind: "objective",
      x: 0.2,
      y: 0.3,
      operationId: addOperationId,
    });
    await expectType(member, "note:updated");

    send(member, {
      type: "note:vote-sticker:move",
      stickerId,
      noteId: targetNoteId,
      x: 0.8,
      y: 0.9,
      operationId: moveOperationId,
    });
    const movedSource = await expectType(member, "note:updated");
    const movedTarget = await expectType(member, "note:updated");

    expect(movedSource.note).toMatchObject({
      id: sourceNoteId,
      dotVotes: {
        objective: { votedByMe: false, ownCount: 0 },
      },
      dotVoteStickers: [],
    });
    expect(movedTarget).toMatchObject({
      operationId: moveOperationId,
      note: {
        id: targetNoteId,
        dotVotes: {
          objective: { votedByMe: true, ownCount: 1 },
        },
        dotVoteStickers: [{ id: stickerId, kind: "objective", x: 0.8, y: 0.9 }],
      },
    });

    send(member, {
      type: "note:vote-sticker:remove",
      stickerId,
      operationId: removeOperationId,
    });
    const removed = await expectType(member, "note:updated");
    expect(removed).toMatchObject({
      operationId: removeOperationId,
      note: {
        id: targetNoteId,
        dotVotes: {
          objective: { votedByMe: false, ownCount: 0 },
        },
        dotVoteStickers: [],
      },
    });

    owner.close();
    member.close();
  });
});

describe("note:delete（pgTAP: DELETE は author のみ）", () => {
  it("個人執筆ステップでは author でも共有付箋を削除できない（前フェーズの記録の凍結）", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    // note:delete がゲートで許可されるのは個人執筆ステップ（1-1 / 2-1）だけで、
    // そこでは共有付箋が凍結される。つまり共有済みの付箋はどのステップでも
    // 削除できない（戻したいときは 1-2 の note:unpublish を使う）。
    await arrangeStep(owner, 1);

    send(owner, { type: "note:delete", noteId });
    const error = await expectType(owner, "error");
    expect(error.code).toBe("forbidden");

    owner.close();
    member.close();
  });

  it("author でないメンバーの削除は forbidden で拒否され、付箋は残る", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    await arrangeStep(owner, 1);

    send(member, { type: "note:delete", noteId });
    const error = await expectType(member, "error");
    expect(error.code).toBe("forbidden");

    // 付箋が残っていることを再接続の snapshot で確認する。
    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.notes.map((n) => n.id)).toContain(noteId);

    reconnected.close();
    owner.close();
  });
});

describe("note:drag（エフェメラル同期）", () => {
  it("同一ユーザーの短時間の開始回数が上限に達すると fresh な dragId でも拒否する", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    await runInRoomDO(room.roomId, (_instance, state) => {
      for (
        let index = 0;
        index < NOTE_DRAG_START_RATE_LIMIT_PER_MINUTE;
        index++
      ) {
        state.storage.sql.exec(
          `INSERT INTO used_note_drag_ids (user_id, drag_id)
           VALUES (?1, ?2)`,
          MEMBER.sub,
          `rate-limit-${index}`,
        );
      }
    });
    const dragId = "30303030-3030-4030-8030-303030303030";

    send(room.member, { type: "note:drag:start", noteId, dragId });

    expect(await expectType(room.member, "note:drag:result")).toMatchObject({
      dragId,
      accepted: false,
    });
    room.owner.close();
    room.member.close();
  });

  it("private 付箋の author でも fresh な dragId では操作権を取得できない", async () => {
    const room = await setupStartedRoom();
    send(room.owner, { type: "note:create" });
    const inserted = await expectType(room.owner, "note:inserted");
    await arrangeStep(room.owner, 2);
    const dragId = "10101010-1010-4010-8010-101010101010";

    send(room.owner, {
      type: "note:drag:start",
      noteId: inserted.note.id,
      dragId,
    });

    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      dragId,
      accepted: false,
    });
    room.owner.close();
    room.member.close();
  });

  it("現在と異なる phase の共有付箋は fresh な dragId でも操作権を取得できない", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    await runInRoomDO(room.roomId, (instance) =>
      instance.setPhase(buildPhaseStep(2, 2), OWNER.sub),
    );
    const dragId = "20202020-2020-4020-8020-202020202020";

    send(room.member, { type: "note:drag:start", noteId, dragId });

    expect(await expectType(room.member, "note:drag:result")).toMatchObject({
      dragId,
      accepted: false,
    });
    room.owner.close();
    room.member.close();
  });

  it("先に開始を受理した接続だけが移動でき、解放後は別メンバーが取得できる", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    const ownerDragId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const memberDragId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    send(room.owner, { type: "note:drag:start", noteId, dragId: ownerDragId });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      dragId: ownerDragId,
      accepted: true,
    });
    send(room.member, {
      type: "note:drag:start",
      noteId,
      dragId: memberDragId,
    });
    expect(await expectType(room.member, "note:drag:result")).toMatchObject({
      dragId: memberDragId,
      accepted: false,
    });

    send(room.member, {
      type: "note:move",
      noteId,
      x: 900,
      y: 900,
    });
    expect(await expectType(room.member, "error")).toMatchObject({
      code: "forbidden",
    });
    send(room.owner, {
      type: "note:drag:move",
      noteId,
      dragId: ownerDragId,
      x: 300,
      y: 400,
    });
    expect(await expectType(room.owner, "note:updated")).toMatchObject({
      note: { id: noteId, x: 300, y: 400 },
    });
    await expectType(room.member, "note:updated");

    send(room.owner, {
      type: "note:drag:end",
      noteId,
      dragId: ownerDragId,
      position: { x: 320, y: 420 },
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");
    send(room.member, {
      type: "note:drag:start",
      noteId,
      dragId: memberDragId,
    });
    expect(await expectType(room.member, "note:drag:result")).toMatchObject({
      accepted: true,
    });

    send(room.owner, {
      type: "note:update-content",
      noteId,
      content: "ロック中も本文は共同編集できる",
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");
    send(room.owner, { type: "note:unpublish", noteId });
    expect(await expectType(room.owner, "error")).toMatchObject({
      code: "forbidden",
    });
    send(room.member, {
      type: "note:drag:end",
      noteId,
      dragId: memberDragId,
      position: null,
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");

    room.owner.close();
    room.member.close();
  });

  it("古い dragId と pointer cancel 相当の終了は位置を上書きしない", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    const dragId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

    send(room.member, { type: "note:drag:start", noteId, dragId });
    await expectType(room.member, "note:drag:result");
    send(room.member, {
      type: "note:drag:move",
      noteId,
      dragId,
      x: 250,
      y: 350,
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");
    send(room.member, {
      type: "note:drag:end",
      noteId,
      dragId,
      position: null,
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");
    send(room.member, {
      type: "note:drag:move",
      noteId,
      dragId,
      x: 999,
      y: 999,
    });

    room.member.close();
    const reconnected = await connectRoomAs(MEMBER, room.roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.notes.find((note) => note.id === noteId)).toMatchObject({
      x: 250,
      y: 350,
    });
    room.owner.close();
    reconnected.close();
  });

  it("終了済みの dragId は同じ接続から再送しても操作権を復活させない", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    const dragId = "45454545-4545-4454-8454-454545454545";

    send(room.owner, { type: "note:drag:start", noteId, dragId });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      dragId,
      accepted: true,
    });
    send(room.owner, {
      type: "note:drag:end",
      noteId,
      dragId,
      position: null,
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");

    send(room.owner, { type: "note:drag:start", noteId, dragId });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      dragId,
      accepted: false,
    });

    room.owner.close();
    room.member.close();
  });

  it("終了済みの dragId は同じユーザーの再接続後も再受理せず、新しい dragId だけを受理する", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    const retiredDragId = "46464646-4646-4464-8464-464646464646";
    const freshDragId = "47474747-4747-4474-8474-474747474747";

    send(room.owner, {
      type: "note:drag:start",
      noteId,
      dragId: retiredDragId,
    });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      dragId: retiredDragId,
      accepted: true,
    });
    send(room.owner, {
      type: "note:drag:end",
      noteId,
      dragId: retiredDragId,
      position: null,
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");
    room.owner.close();

    const reconnected = await connectRoomAs(OWNER, room.roomId);
    await expectType(reconnected, "snapshot");
    send(reconnected, {
      type: "note:drag:start",
      noteId,
      dragId: retiredDragId,
    });
    expect(await expectType(reconnected, "note:drag:result")).toMatchObject({
      dragId: retiredDragId,
      accepted: false,
    });
    send(reconnected, {
      type: "note:drag:start",
      noteId,
      dragId: freshDragId,
    });
    expect(await expectType(reconnected, "note:drag:result")).toMatchObject({
      dragId: freshDragId,
      accepted: true,
    });

    reconnected.close();
    room.member.close();
  });

  it("33回以上前に終了した dragId も同じ接続からの replay では復活しない", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    const dragIds = Array.from(
      { length: 34 },
      (_, index) =>
        `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    );

    for (const dragId of dragIds) {
      send(room.owner, { type: "note:drag:start", noteId, dragId });
      expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
        dragId,
        accepted: true,
      });
      send(room.owner, {
        type: "note:drag:end",
        noteId,
        dragId,
        position: null,
      });
      await expectType(room.owner, "note:updated");
      await expectType(room.member, "note:updated");
    }

    send(room.owner, {
      type: "note:drag:start",
      noteId,
      dragId: dragIds[0],
    });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      dragId: dragIds[0],
      accepted: false,
    });
    const ownerAttachment = await runInRoomDO(room.roomId, (_instance, state) =>
      state
        .getWebSockets()
        .map((socket) => socket.deserializeAttachment())
        .find(
          (attachment) =>
            typeof attachment === "object" &&
            attachment !== null &&
            "userId" in attachment &&
            attachment.userId === OWNER.sub,
        ),
    );
    expect(ownerAttachment).not.toHaveProperty("retiredDragIds");

    room.owner.close();
    room.member.close();
  });

  it("切断で操作権を解放し、別メンバーが取得できる", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    send(room.member, {
      type: "note:drag:start",
      noteId,
      dragId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    });
    await expectType(room.member, "note:drag:result");
    room.member.close();
    await expectType(room.owner, "note:updated");
    await expectType(room.owner, "cursor:left");

    send(room.owner, {
      type: "note:drag:start",
      noteId,
      dragId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      accepted: true,
    });
    room.owner.close();
  });

  it("フェーズ変更で操作権を解放し、次ステップへ持ち越さない", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    send(room.member, {
      type: "note:drag:start",
      noteId,
      dragId: "12121212-1212-4121-8121-121212121212",
    });
    await expectType(room.member, "note:drag:result");
    await arrangeSharingComplete(room.roomId);
    await endTimerForTest(room.roomId);
    send(room.owner, {
      type: "phase:next",
      ...(await currentPhaseExpectation(room.roomId)),
    });
    await expectType(room.owner, "snapshot");
    await expectType(room.member, "snapshot");
    await expectType(room.owner, "phase:updated");
    await expectType(room.member, "phase:updated");

    await startTimerForTest(room.roomId);
    send(room.member, {
      type: "note:drag:start",
      noteId,
      dragId: "12121212-1212-4121-8121-121212121212",
    });
    expect(await expectType(room.member, "note:drag:result")).toMatchObject({
      accepted: false,
    });

    send(room.owner, {
      type: "note:drag:start",
      noteId,
      dragId: "34343434-3434-4343-8343-343434343434",
    });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      accepted: true,
    });
    room.owner.close();
    room.member.close();
  });
});

describe("cursor presence（名前付きの一時同期）", () => {
  it("3-3の有効な共有drag中も余白cursorを中継し、付箋の評価位置を変えない", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    await runInRoomDO(room.roomId, async (instance, state) => {
      state.storage.sql.exec(
        "UPDATE notes SET phase = 3, x = 50, y = 50 WHERE id = ?1",
        noteId,
      );
      await instance.setPhase(buildPhaseStep(3, 3), OWNER.sub);
    });
    const dragId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    send(room.owner, { type: "note:drag:start", noteId, dragId });
    expect(await expectType(room.owner, "note:drag:result")).toMatchObject({
      accepted: true,
    });
    // マップのdrag状態のbroadcastを先に消費する。
    await expectType(room.member, "idea-map:state");
    send(room.owner, {
      type: "cursor:update",
      x: 110,
      y: -10,
      draggingNoteId: noteId,
    });
    expect(
      (await expectType(room.member, "cursor:updated")).cursor,
    ).toMatchObject({ x: 110, y: -10, draggingNoteId: noteId });
    const position = await runInRoomDO(room.roomId, (_instance, state) =>
      state.storage.sql
        .exec("SELECT x, y FROM notes WHERE id = ?1", noteId)
        .one(),
    );
    expect(position).toMatchObject({ x: 50, y: 50 });
    room.owner.close();
    room.member.close();
  });

  it("3-3の余白でもprivate付箋を操作対象として漏らさず、3-4では位置自体を配信しない", async () => {
    const room = await setupStartedRoom();
    await runInRoomDO(room.roomId, (instance) =>
      instance.setPhase(buildPhaseStep(1, 3), OWNER.sub),
    );
    send(room.owner, { type: "note:create" });
    const drafted = await expectType(room.owner, "note:inserted");
    await runInRoomDO(room.roomId, (instance) =>
      instance.setPhase(buildPhaseStep(3, 3), OWNER.sub),
    );
    send(room.owner, {
      type: "cursor:update",
      x: 110,
      y: -10,
      draggingNoteId: drafted.note.id,
    });
    expect(
      await Promise.race([
        room.member.next(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
      ]),
    ).toBeNull();
    await runInRoomDO(room.roomId, (instance) =>
      instance.setPhase(buildPhaseStep(4, 3), OWNER.sub),
    );
    send(room.owner, { type: "cursor:update", x: 110, y: -10 });
    expect(
      await Promise.race([
        room.member.next(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
      ]),
    ).toBeNull();
    room.owner.close();
    room.member.close();
  });

  // 共有（3-2）は、付箋を動かしていないカーソルを中継しない。
  it.each([3, 5])(
    "3-%iではマップ外カーソルを中継し、存在しない操作対象は中継しない",
    async (step) => {
      const room = await setupStartedRoom();
      await runInRoomDO(room.roomId, (instance) =>
        instance.setPhase(buildPhaseStep(step, 3), OWNER.sub),
      );
      send(room.owner, { type: "cursor:update", x: 110, y: -10 });
      expect(
        (await expectType(room.member, "cursor:updated")).cursor,
      ).toMatchObject({
        userId: OWNER.sub,
        x: 110,
        y: -10,
        draggingNoteId: null,
      });
      const privateNoteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      send(room.owner, {
        type: "cursor:update",
        x: 110,
        y: -10,
        draggingNoteId: privateNoteId,
      });
      expect(
        await Promise.race([
          room.member.next(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
        ]),
      ).toBeNull();
      room.owner.close();
      room.member.close();
    },
  );

  it("共有作業中はメンバー・付箋と同じサーバー由来の色を付けて他メンバーだけへ中継する", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    await arrangeStep(room.owner, 2);
    const dragId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    send(room.owner, { type: "note:drag:start", noteId, dragId });
    await expectType(room.owner, "note:drag:result");

    send(room.owner, {
      type: "cursor:update",
      x: 320,
      y: 240,
      draggingNoteId: noteId,
      userId: MEMBER.sub,
      name: "spoofed",
      color: "red",
    });

    const received = await expectType(room.member, "cursor:updated");
    const assignedColors = await runInRoomDO(
      room.roomId,
      (_instance, state) => {
        const member = state.storage.sql
          .exec("SELECT color FROM members WHERE user_id = ?1", OWNER.sub)
          .toArray()[0] as { color: string } | undefined;
        const note = state.storage.sql
          .exec("SELECT color FROM notes WHERE id = ?1", noteId)
          .toArray()[0] as { color: string } | undefined;
        return { member: member?.color, note: note?.color };
      },
    );
    expect(received.cursor).toEqual({
      userId: OWNER.sub,
      name: OWNER.name,
      color: expect.stringMatching(NOTE_COLOR_PATTERN),
      x: 320,
      y: 240,
      draggingNoteId: noteId,
    });
    expect(received.cursor.color).toBe(assignedColors.member);
    expect(assignedColors.note).toBe(assignedColors.member);

    send(room.owner, {
      type: "note:drag:end",
      noteId,
      dragId,
      position: { x: 321, y: 241 },
    });
    expect((await room.owner.next()).type).toBe("note:updated");

    room.owner.close();
    room.member.close();
  });

  it("個人執筆・ステルス投票ではカーソルを配信しない", async () => {
    const room = await setupStartedRoom();

    send(room.owner, {
      type: "cursor:update",
      x: 10,
      y: 20,
      draggingNoteId: null,
    });
    expect(
      await Promise.race([
        room.member.next(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
      ]),
    ).toBeNull();

    await arrangeStep(room.owner, 4);
    send(room.owner, {
      type: "cursor:update",
      x: 30,
      y: 40,
      draggingNoteId: null,
    });
    expect(
      await Promise.race([
        room.member.next(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
      ]),
    ).toBeNull();

    room.owner.close();
    room.member.close();
  });

  it("private・存在しない付箋を操作対象として漏らさない", async () => {
    const room = await setupStartedRoom();
    send(room.owner, { type: "note:create" });
    const drafted = await expectType(room.owner, "note:inserted");
    await arrangeStep(room.owner, 2);

    send(room.owner, {
      type: "cursor:update",
      x: 10,
      y: 20,
      draggingNoteId: drafted.note.id,
    });
    expect(
      await Promise.race([
        room.member.next(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 50)),
      ]),
    ).toBeNull();

    room.owner.close();
    room.member.close();
  });

  it("cursor:leave と WebSocket 切断を他メンバーへ通知する", async () => {
    const room = await setupStartedRoom();
    await arrangeStep(room.owner, 3);

    send(room.owner, { type: "cursor:update", x: 10, y: 20 });
    await expectType(room.member, "cursor:updated");
    send(room.owner, { type: "cursor:leave" });
    expect(await expectType(room.member, "cursor:left")).toEqual({
      type: "cursor:left",
      userId: OWNER.sub,
    });

    send(room.owner, { type: "cursor:update", x: 30, y: 40 });
    await expectType(room.member, "cursor:updated");
    room.owner.close();
    expect(await expectType(room.member, "cursor:left")).toEqual({
      type: "cursor:left",
      userId: OWNER.sub,
    });

    room.member.close();
  });

  it("cursor:leave はドラッグを破棄し、保存済みの最終位置を本人と相手へ再配信する", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    const dragId = "56565656-5656-4565-8565-565656565656";

    send(room.owner, { type: "note:drag:start", noteId, dragId });
    await expectType(room.owner, "note:drag:result");
    send(room.owner, {
      type: "note:drag:move",
      noteId,
      dragId,
      x: 250,
      y: 350,
    });
    await expectType(room.owner, "note:updated");
    await expectType(room.member, "note:updated");
    send(room.owner, {
      type: "cursor:update",
      x: 260,
      y: 360,
      draggingNoteId: noteId,
    });
    await expectType(room.member, "cursor:updated");

    send(room.owner, { type: "cursor:leave" });
    expect(await expectType(room.owner, "note:updated")).toMatchObject({
      note: { id: noteId, x: 250, y: 350 },
    });
    expect(await expectType(room.member, "note:updated")).toMatchObject({
      note: { id: noteId, x: 250, y: 350 },
    });
    expect(await expectType(room.member, "cursor:left")).toEqual({
      type: "cursor:left",
      userId: OWNER.sub,
    });

    send(room.owner, {
      type: "note:drag:move",
      noteId,
      dragId,
      x: 999,
      y: 999,
    });
    room.owner.close();
    const reconnected = await connectRoomAs(OWNER, room.roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.notes.find((note) => note.id === noteId)).toMatchObject({
      x: 250,
      y: 350,
    });

    reconnected.close();
    room.member.close();
  });

  it("同じユーザーの別接続にカーソルが残る間は切断を通知しない", async () => {
    const room = await setupStartedRoom();
    await arrangeStep(room.owner, 3);
    const anotherOwner = await connectRoomAs(OWNER, room.roomId);
    await expectType(anotherOwner, "snapshot");

    send(room.owner, { type: "cursor:update", x: 10, y: 20 });
    await expectType(room.member, "cursor:updated");
    send(anotherOwner, { type: "cursor:update", x: 30, y: 40 });
    await expectType(room.member, "cursor:updated");
    const leaves: ServerMessage[] = [];
    room.member.ws.addEventListener("message", (event) => {
      const message = parseServerMessage(event.data);
      if (message?.type === "cursor:left") leaves.push(message);
    });

    room.owner.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(leaves).toEqual([]);

    anotherOwner.close();
    await expectType(room.member, "cursor:left");
    expect(leaves).toEqual([{ type: "cursor:left", userId: OWNER.sub }]);
    room.member.close();
  });

  it("同じユーザーの別接続にカーソルが残る間は cursor:leave を通知しない", async () => {
    const room = await setupStartedRoom();
    await arrangeStep(room.owner, 3);
    const anotherOwner = await connectRoomAs(OWNER, room.roomId);
    await expectType(anotherOwner, "snapshot");

    send(room.owner, { type: "cursor:update", x: 10, y: 20 });
    await expectType(room.member, "cursor:updated");
    send(anotherOwner, { type: "cursor:update", x: 30, y: 40 });
    await expectType(room.member, "cursor:updated");
    const leaves: ServerMessage[] = [];
    room.member.ws.addEventListener("message", (event) => {
      const message = parseServerMessage(event.data);
      if (message?.type === "cursor:left") leaves.push(message);
    });

    send(room.owner, { type: "cursor:leave" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(leaves).toEqual([]);

    send(anotherOwner, { type: "cursor:leave" });
    await expectType(room.member, "cursor:left");
    expect(leaves).toEqual([{ type: "cursor:left", userId: OWNER.sub }]);

    room.owner.close();
    anotherOwner.close();
    room.member.close();
  });

  it("別接続に通常カーソルが残る場合、active tab の leave はカーソルを残して drag だけ解除する", async () => {
    const room = await setupStartedRoom();
    const noteId = await createNote(room);
    await arrangeStep(room.owner, 3);
    const anotherOwner = await connectRoomAs(OWNER, room.roomId);
    await expectType(anotherOwner, "snapshot");
    const dragId = "67676767-6767-4767-8767-676767676767";

    send(anotherOwner, { type: "cursor:update", x: 30, y: 40 });
    await expectType(room.member, "cursor:updated");
    send(room.owner, { type: "note:drag:start", noteId, dragId });
    await expectType(room.owner, "note:drag:result");
    send(room.owner, {
      type: "note:drag:move",
      noteId,
      dragId,
      x: 250,
      y: 350,
    });
    await expectType(room.owner, "note:updated");
    await expectType(anotherOwner, "note:updated");
    await expectType(room.member, "note:updated");
    send(room.owner, {
      type: "cursor:update",
      x: 260,
      y: 360,
      draggingNoteId: noteId,
    });
    await expectType(room.member, "cursor:updated");

    send(room.owner, { type: "cursor:leave" });
    await expectType(room.owner, "note:updated");
    await expectType(anotherOwner, "note:updated");
    await expectType(room.member, "note:updated");
    expect(await expectType(room.member, "cursor:drag-ended")).toEqual({
      type: "cursor:drag-ended",
      userId: OWNER.sub,
    });

    room.owner.close();
    anotherOwner.close();
    room.member.close();
  });
});

describe("入力検証（コントラクト境界）", () => {
  it("不正な JSON は invalid-message エラーになり、接続は維持される", async () => {
    const { owner, member } = await setupStartedRoom();

    owner.ws.send("not-json{{{");
    const error = await expectType(owner, "error");
    expect(error.code).toBe("invalid-message");

    // 接続が生きていることを確認: 続けて正常な操作ができる。
    send(owner, { type: "note:create" });
    await expectType(owner, "note:inserted");

    owner.close();
    member.close();
  });

  it("本文が2000文字を超える更新は invalid-message で拒否される", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    send(owner, {
      type: "note:update-content",
      noteId,
      content: "あ".repeat(2001),
    });
    const error = await expectType(owner, "error");
    expect(error.code).toBe("invalid-message");

    owner.close();
    member.close();
  });

  it("安全上限を超える move は invalid-message で拒否される", async () => {
    const { owner, member } = await setupStartedRoom();
    const noteId = await createNote({ owner, member });

    send(owner, { type: "note:move", noteId, x: -1_000_001, y: 1_000_001 });
    const error = await expectType(owner, "error");
    expect(error.code).toBe("invalid-message");

    owner.close();
    member.close();
  });
});

describe("グループ指向のグループ同期", () => {
  it("Step 1-2 の移動では既存グループを自動再編成しない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });
    const groupId = "44444444-4444-4444-8444-444444444444";

    await arrangeStep(owner, 3);
    send(owner, {
      type: "group:create",
      group: {
        id: groupId,
        name: "維持するグループ",
        noteIds: [firstNoteId, secondNoteId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    await expectType(owner, "group:updated");
    await expectType(member, "group:updated");

    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:move",
      noteId: firstNoteId,
      x: 1_200,
      y: 1_200,
    });
    await expectType(owner, "note:updated");
    await expectType(member, "note:updated");

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.groups).toEqual([
      expect.objectContaining({
        id: groupId,
        noteIds: [firstNoteId, secondNoteId],
      }),
    ]);

    owner.close();
    reconnected.close();
  });

  it("Step 1-2 から Step 1-3 への進行では既存グループを自動再編成しない", async () => {
    const { roomId, owner, member } = await setupStartedRoom();
    const firstNoteId = await createNote({ owner, member });
    const secondNoteId = await createNote({ owner, member });
    const groupId = "55555555-5555-4555-8555-555555555556";

    await arrangeStep(owner, 3);
    send(owner, {
      type: "group:create",
      group: {
        id: groupId,
        name: "遷移で維持するグループ",
        noteIds: [firstNoteId, secondNoteId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    await expectType(owner, "group:updated");
    await expectType(member, "group:updated");

    await arrangeStep(owner, 2);
    send(owner, {
      type: "note:move",
      noteId: firstNoteId,
      x: 1_200,
      y: 1_200,
    });
    await expectType(owner, "note:updated");
    await expectType(member, "note:updated");

    await arrangeSharingComplete(roomId);
    await endTimerForTest(roomId);
    send(owner, {
      type: "phase:next",
      ...(await currentPhaseExpectation(roomId)),
    });
    // 共有ステップ（Step 1-2）を抜けるときは配置と下書きを同期するため、
    // phase:updated の前に snapshot が再送される。
    await expectType(owner, "snapshot");
    await expectType(member, "snapshot");
    await expectType(owner, "phase:updated");
    await expectType(member, "phase:updated");

    member.close();
    const reconnected = await connectRoomAs(MEMBER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.groups).toEqual([
      expect.objectContaining({
        id: groupId,
        noteIds: [firstNoteId, secondNoteId],
      }),
    ]);

    owner.close();
    reconnected.close();
  });

  it("非公開付箋を含むグループの作成は拒否される", async () => {
    const { owner, member } = await setupStartedRoom();
    const sharedNoteId = await createNote({ owner, member });
    await arrangeStep(owner, 1);
    send(owner, { type: "note:create" });
    const drafted = await expectType(owner, "note:inserted");

    await arrangeStep(owner, 3);

    send(owner, {
      type: "group:create",
      group: {
        id: "33333333-3333-4333-8333-333333333333",
        name: "非公開グループ",
        noteIds: [drafted.note.id, sharedNoteId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    expect((await expectType(owner, "error")).code).toBe("forbidden");

    owner.close();
    member.close();
  });

  it("グループを作成・更新でき、再接続時に復元され、付箋の離脱・削除で自動消滅すること", async () => {
    const { roomId, owner, member } = await setupStartedRoom();

    // 付箋を2個作成
    const noteId1 = await createNote({ owner, member });
    const noteId2 = await createNote({ owner, member });

    await arrangeStep(owner, 3);

    // G1: [noteId1, noteId2] のグループ作成
    const groupId = "11111111-1111-4111-8111-111111111111";
    const group = {
      id: groupId,
      name: "テストグループ",
      noteIds: [noteId1, noteId2],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    send(owner, {
      type: "group:create",
      group,
    });

    // 配信確認
    const ownerCreate = await expectType(owner, "group:updated");
    expect(ownerCreate.group.id).toBe(groupId);
    expect(ownerCreate.group.name).toBe("テストグループ");

    const memberCreate = await expectType(member, "group:updated");
    expect(memberCreate.group.id).toBe(groupId);

    // グループ名を更新
    send(owner, {
      type: "group:update-name",
      groupId,
      name: "更新されたグループ",
    });

    const ownerUpdate = await expectType(owner, "group:updated");
    expect(ownerUpdate.group.name).toBe("更新されたグループ");

    const memberUpdate = await expectType(member, "group:updated");
    expect(memberUpdate.group.name).toBe("更新されたグループ");

    // 切断して再接続
    owner.close();
    member.close();
    const reconnected = await connectRoomAs(OWNER, roomId);
    const snapshot = await expectType(reconnected, "snapshot");
    expect(snapshot.groups).toBeDefined();
    expect(snapshot.groups?.find((g) => g.id === groupId)?.name).toBe(
      "更新されたグループ",
    );

    // Step 1-3 の移動で付箋1を離すと、残り付箋が1個になり自動消滅する。
    const member2 = await connectRoomAs(MEMBER, roomId);
    await expectType(member2, "snapshot");

    send(reconnected, {
      type: "note:move",
      noteId: noteId1,
      x: 1_200,
      y: 1_200,
    });
    await expectType(reconnected, "note:updated");
    await expectType(member2, "note:updated");

    // グループ消滅イベントが飛んでくるはず
    const ownerDel = await expectType(reconnected, "group:deleted");
    expect(ownerDel.groupId).toBe(groupId);

    const memberDel = await expectType(member2, "group:deleted");
    expect(memberDel.groupId).toBe(groupId);

    reconnected.close();
    member2.close();
  });

  it("存在しない代表付箋IDへのグループ名更新は not-found で拒否されること", async () => {
    const { owner, member } = await setupStartedRoom();
    const fakeId = "99999999-9999-4999-8999-999999999999";

    await arrangeStep(owner, 3);

    send(owner, {
      type: "group:update-name",
      groupId: fakeId,
      name: "エラーグループ",
    });

    const error = await expectType(owner, "error");
    expect(error.code).toBe("not-found");

    owner.close();
    member.close();
  });
});
