// 成果の PRD の下書きを、完了ルームの閲覧者だけが節ごとに読み書きでき、書いた版を消さずに残すことを確かめる。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  PRD_SECTION_KEYS,
  PRD_SECTION_VERSIONS_MAX,
  type PrdResponse,
} from "../contracts/outcome-prd";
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
  sub: "71111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "host@test.invalid",
};
const guest = {
  sub: "72222222-2222-4222-8222-222222222222",
  name: "Guest",
  email: "guest@test.invalid",
};
const outsider = {
  sub: "73333333-3333-4333-8333-333333333333",
  name: "Other",
  email: "other@test.invalid",
};

async function request(
  path: string,
  user: TestUser | null = host,
  method = "GET",
  body?: unknown,
) {
  return worker.fetch(
    new Request(`https://api.test/api/${path}`, {
      method,
      headers: {
        ...(user ? { Cookie: await sessionCookieFor(user) } : {}),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}
function versions(roomId: string, section: string) {
  return runInRoomDO(roomId, (_instance, state) =>
    state.storage.sql
      .exec<{ revision: number; body: string; author: string }>(
        "SELECT revision,body,author FROM outcome_prd_versions WHERE section=? ORDER BY revision",
        section,
      )
      .toArray(),
  );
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
  return { ...room, socket };
}

describe("成果の PRD の下書き", () => {
  it("未認証は401、閲覧者でない人と完了前は同じ404にする", async () => {
    const room = await createRoomAs(host);
    expect((await request(`completed-rooms/${room.roomId}/prd`)).status).toBe(
      404,
    );
    const completed = await complete();
    try {
      const path = `completed-rooms/${completed.roomId}/prd`;
      expect((await request(path, null)).status).toBe(401);
      expect((await request(path, outsider)).status).toBe(404);
      expect(
        (
          await request(path, outsider, "POST", {
            section: "problem",
            revision: 0,
            body: "書けない",
          })
        ).status,
      ).toBe(404);
      expect((await request(path, host, "DELETE")).status).toBe(405);
    } finally {
      completed.socket.close();
    }
  });

  it("参加者が書いた節を参加者全員が読め、ほかの節は空のまま返す", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/prd`;
      const initial = (await (
        await request(path, guest)
      ).json()) as PrdResponse;
      expect(initial.source).toEqual({
        issue: "決定1",
        question: "決定2",
        idea: "決定3",
      });
      expect(initial.sections.map((section) => section.key)).toEqual([
        ...PRD_SECTION_KEYS,
      ]);
      expect(initial.sections[0]).toEqual({
        key: "problem",
        body: "",
        revision: 0,
        updatedAt: null,
        author: null,
      });
      const saved = await request(path, host, "POST", {
        section: "problem",
        revision: 0,
        body: "空きコマに一緒に勉強する仲間が見つからない",
      });
      expect(saved.status).toBe(200);
      expect(saved.headers.get("Cache-Control")).toBe("private, no-store");
      const read = (await (await request(path, guest)).json()) as PrdResponse;
      expect(read.sections[0]).toEqual({
        key: "problem",
        body: "空きコマに一緒に勉強する仲間が見つからない",
        revision: 1,
        updatedAt: expect.any(Number),
        author: "person",
      });
      // 別の節は版が独立している。problem の版が進んでいても 0 で保存できる。
      const users = await request(path, guest, "POST", {
        section: "users",
        revision: 0,
        body: "1 年生",
      });
      expect(users.status).toBe(200);
    } finally {
      room.socket.close();
    }
  });

  it("同じ節を古い版で保存すると409で最新を返し、上書きしない", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/prd`;
      await request(path, host, "POST", {
        section: "solution",
        revision: 0,
        body: "先に書いた案",
      });
      const stale = await request(path, guest, "POST", {
        section: "solution",
        revision: 0,
        body: "後から書いた案",
      });
      expect(stale.status).toBe(409);
      const conflict = (await stale.json()) as { latest: PrdResponse };
      expect(
        conflict.latest.sections.find((section) => section.key === "solution")
          ?.body,
      ).toBe("先に書いた案");
    } finally {
      room.socket.close();
    }
  });

  it("書き直しても前の版を消さずに残し、人が続けて直した分は1つの版にまとめる", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/prd`;
      const save = (revision: number, body: string) =>
        request(path, host, "POST", { section: "features", revision, body });
      await save(0, "最初の機能");
      // 10 分より前に書いた版は、書き直しても残る。
      await runInRoomDO(room.roomId, (_instance, state) => {
        state.storage.sql.exec(
          "UPDATE outcome_prd_versions SET created_at=created_at-660000",
        );
      });
      await save(1, "書き直した機能");
      // 10 分以内に人が続けて直した分は、直前の版に重ねて版の数を増やさない。
      await save(2, "続けて直した機能");
      const same = (await (
        await save(3, "続けて直した機能")
      ).json()) as PrdResponse;
      expect(
        same.sections.find((section) => section.key === "features")?.revision,
      ).toBe(3);
      expect(await versions(room.roomId, "features")).toEqual([
        { revision: 1, body: "最初の機能", author: "person" },
        { revision: 3, body: "続けて直した機能", author: "person" },
      ]);
    } finally {
      room.socket.close();
    }
  });

  it("AI が書いた版は、すぐ後に人が直しても重ねずに残す", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/prd`;
      const result = await runInRoomDO(room.roomId, (instance) =>
        instance.updateOutcomePrd(
          host.sub,
          { section: "metrics", revision: 0, body: "AI の下書き" },
          "ai",
        ),
      );
      expect(result?.kind).toBe("saved");
      await request(path, guest, "POST", {
        section: "metrics",
        revision: 1,
        body: "人が直した指標",
      });
      expect(await versions(room.roomId, "metrics")).toEqual([
        { revision: 1, body: "AI の下書き", author: "ai" },
        { revision: 2, body: "人が直した指標", author: "person" },
      ]);
    } finally {
      room.socket.close();
    }
  });

  it("版が上限に達しても書けなくはせず、最新の版を書き換えて前の版は残す", async () => {
    const room = await complete();
    try {
      await runInRoomDO(room.roomId, (_instance, state) => {
        for (let revision = 1; revision <= PRD_SECTION_VERSIONS_MAX; revision++)
          state.storage.sql.exec(
            "INSERT INTO outcome_prd_versions(section,revision,body,author,created_at) VALUES('problem',?,?,'ai',0)",
            revision,
            `版${revision}`,
          );
      });
      const saved = await request(
        `completed-rooms/${room.roomId}/prd`,
        guest,
        "POST",
        {
          section: "problem",
          revision: PRD_SECTION_VERSIONS_MAX,
          body: "上限の後に書いた本文",
        },
      );
      expect(saved.status).toBe(200);
      const rows = await versions(room.roomId, "problem");
      expect(rows).toHaveLength(PRD_SECTION_VERSIONS_MAX);
      expect(rows.at(-2)?.body).toBe(`版${PRD_SECTION_VERSIONS_MAX - 1}`);
      expect(rows.at(-1)).toEqual({
        revision: PRD_SECTION_VERSIONS_MAX + 1,
        body: "上限の後に書いた本文",
        author: "person",
      });
    } finally {
      room.socket.close();
    }
  });

  it("知らない節・長すぎる本文・書き手の偽装は400で拒む", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/prd`;
      for (const body of [
        { section: "secret", revision: 0, body: "x" },
        { section: "problem", revision: 0, body: "x".repeat(4001) },
        { section: "problem", revision: 0, body: "x", author: "ai" },
        { section: "problem", revision: -1, body: "x" },
      ])
        expect((await request(path, host, "POST", body)).status).toBe(400);
    } finally {
      room.socket.close();
    }
  });
});
