// 決めた後の「次の一歩」を、完了ルームの閲覧者だけが読み書きでき、成果と同じ期限で消えることを確かめる。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  EMPTY_FOLLOW_THROUGH_PLAN,
  type FollowThroughResponse,
} from "../contracts/outcome-follow-through";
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
  sub: "61111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "host@test.invalid",
};
const guest = {
  sub: "62222222-2222-4222-8222-222222222222",
  name: "Guest",
  email: "guest@test.invalid",
};
const outsider = {
  sub: "63333333-3333-4333-8333-333333333333",
  name: "Other",
  email: "other@test.invalid",
};
const step = {
  id: "8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11",
  owner: "山田",
  action: "5人に最近の困りごとを聞く",
  due: "2026-12-07",
  status: "planned",
} as const;

async function request(
  path: string,
  user: TestUser | null = host,
  method = "GET",
  body?: unknown,
  settings: Record<string, string> = {},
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
    { ...env, ...settings },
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

describe("決めた後の次の一歩", () => {
  it("未認証は401、閲覧者でない人と完了前は同じ404にする", async () => {
    const room = await createRoomAs(host);
    expect(
      (await request(`completed-rooms/${room.roomId}/follow-through`)).status,
    ).toBe(404);
    const completed = await complete();
    try {
      const path = `completed-rooms/${completed.roomId}/follow-through`;
      expect((await request(path, null)).status).toBe(401);
      expect((await request(path, outsider)).status).toBe(404);
      expect(
        (
          await request(path, outsider, "POST", {
            section: "steps",
            revision: 0,
            value: [step],
          })
        ).status,
      ).toBe(404);
    } finally {
      completed.socket.close();
    }
  });

  it("参加者が書いた一歩を参加者全員が読め、決まった3件を下書きの元に返す", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      const initial = (await (
        await request(path, guest)
      ).json()) as FollowThroughResponse;
      expect(initial).toEqual({
        expiresAt: expect.any(Number),
        revision: 0,
        updatedAt: null,
        plan: EMPTY_FOLLOW_THROUGH_PLAN,
        source: { issue: "決定1", question: "決定2", idea: "決定3" },
      });
      const saved = await request(path, host, "POST", {
        section: "steps",
        revision: 0,
        value: [step],
      });
      expect(saved.status).toBe(200);
      expect(saved.headers.get("Cache-Control")).toBe("private, no-store");
      const read = (await (
        await request(path, guest)
      ).json()) as FollowThroughResponse;
      expect(read.revision).toBe(1);
      expect(read.updatedAt).toEqual(expect.any(Number));
      expect(read.plan.steps).toEqual([step]);
      const learned = await request(path, guest, "POST", {
        section: "learning",
        revision: 1,
        value: { observation: "3人が困っていた", insight: "", decision: null },
      });
      expect(
        ((await learned.json()) as FollowThroughResponse).plan,
      ).toMatchObject({
        steps: [step],
        learning: { observation: "3人が困っていた" },
      });
    } finally {
      room.socket.close();
    }
  });

  it("古い版の更新は上書きせず、409と最新を返す", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      await request(path, host, "POST", {
        section: "steps",
        revision: 0,
        value: [step],
      });
      const stale = await request(path, guest, "POST", {
        section: "steps",
        revision: 0,
        value: [],
      });
      expect(stale.status).toBe(409);
      expect(await stale.json()).toMatchObject({
        error: expect.any(String),
        latest: { revision: 1, plan: { steps: [step] } },
      });
    } finally {
      room.socket.close();
    }
  });

  it("不正な入力・大きすぎる本文・対応しない操作を拒否する", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      expect(
        (
          await request(path, host, "POST", {
            section: "steps",
            revision: 0,
            value: [{ ...step, owner: "" }],
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(path, host, "POST", {
            section: "steps",
            revision: 0,
            value: [step],
            padding: "a".repeat(20000),
          })
        ).status,
      ).toBe(400);
      expect((await request(path, host, "DELETE")).status).toBe(405);
    } finally {
      room.socket.close();
    }
  });

  it("AI を出さない環境でも書けて、運営向けの D1 には本文を写さない", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      const saved = await request(
        path,
        host,
        "POST",
        { section: "steps", revision: 0, value: [step] },
        { AI_FEATURES: "disabled", OPERATOR_OUTCOME_ACCESS: "disabled" },
      );
      expect(saved.status).toBe(200);
      const reason = "失敗の理由は運営に見せない";
      const storyboard = "1 コマ目は運営に見せない";
      for (const [revision, update] of [
        [
          1,
          {
            section: "premortem",
            value: [{ id: crypto.randomUUID(), text: reason }],
          },
        ],
        [2, { section: "storyboard", value: [storyboard, "", "", "", "", ""] }],
      ] as const)
        expect(
          (
            await request(
              path,
              host,
              "POST",
              { ...update, revision },
              { AI_FEATURES: "disabled", OPERATOR_OUTCOME_ACCESS: "disabled" },
            )
          ).status,
        ).toBe(200);
      await runInRoomDO(room.roomId, async (instance) => {
        await instance.alarm();
      });
      for (const table of [
        "shared_outcomes",
        "progress_history_snapshots",
        "completed_room_viewers",
      ]) {
        const rows = await env.DB.prepare(`SELECT * FROM ${table}`).all();
        for (const text of [step.action, reason, storyboard])
          expect(JSON.stringify(rows.results), table).not.toContain(text);
      }
    } finally {
      room.socket.close();
    }
  });

  it("期限が過ぎたら削除を待たずに読み書きを止め、閲覧権を外された人も404にする", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      await request(path, host, "POST", {
        section: "steps",
        revision: 0,
        value: [step],
      });
      await runInRoomDO(room.roomId, (_instance, state) => {
        state.storage.sql.exec(
          "UPDATE completed_room SET viewers_json=?",
          JSON.stringify([host.sub]),
        );
      });
      expect((await request(path, guest)).status).toBe(404);
      expect(
        (
          await request(path, guest, "POST", {
            section: "steps",
            revision: 1,
            value: [],
          })
        ).status,
      ).toBe(404);
      await runInRoomDO(room.roomId, (_instance, state) => {
        state.storage.sql.exec(
          "UPDATE completed_room SET expires_at=?",
          Date.now() - 1,
        );
      });
      expect((await request(path)).status).toBe(404);
      expect(
        (
          await request(path, host, "POST", {
            section: "steps",
            revision: 1,
            value: [],
          })
        ).status,
      ).toBe(404);
      await runInRoomDO(room.roomId, (_instance, state) => {
        const row = state.storage.sql
          .exec<{ revision: number; plan_json: string }>(
            "SELECT revision,plan_json FROM outcome_follow_through",
          )
          .toArray()[0];
        expect(row?.revision).toBe(1);
        expect(row?.plan_json).toContain(step.action);
      });
    } finally {
      room.socket.close();
    }
  });

  it("成果の期限が来たら次の一歩も消し、読めなくする", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      await request(path, host, "POST", {
        section: "steps",
        revision: 0,
        value: [step],
      });
      await runInRoomDO(room.roomId, async (instance, state) => {
        state.storage.sql.exec(
          "UPDATE completed_room SET expires_at=?",
          Date.now(),
        );
        state.storage.sql.exec(
          "UPDATE shared_outcome_state SET expires_at=?",
          Date.now(),
        );
        await instance.alarm();
        expect(
          state.storage.sql
            .exec("SELECT * FROM outcome_follow_through")
            .toArray(),
        ).toHaveLength(0);
      });
      expect((await request(path)).status).toBe(404);
    } finally {
      room.socket.close();
    }
  });

  it("4 つの区画を足す前に保存した計画も、書いた一歩を残したまま読み書きできる", async () => {
    const room = await complete();
    try {
      const path = `completed-rooms/${room.roomId}/follow-through`;
      const { assumptions, premortem, experiment, storyboard, ...before } = {
        ...EMPTY_FOLLOW_THROUGH_PLAN,
        steps: [step],
      };
      await runInRoomDO(room.roomId, (_instance, state) => {
        state.storage.sql.exec(
          "INSERT INTO outcome_follow_through(id,revision,plan_json,updated_at) VALUES(1,4,?,?)",
          JSON.stringify(before),
          Date.now(),
        );
      });
      const read = (await (
        await request(path, guest)
      ).json()) as FollowThroughResponse;
      expect(read.revision).toBe(4);
      expect(read.plan).toEqual({
        ...EMPTY_FOLLOW_THROUGH_PLAN,
        steps: [step],
      });
      const reason = { id: crypto.randomUUID(), text: "誰も使わなかった" };
      const saved = await request(path, guest, "POST", {
        section: "premortem",
        revision: 4,
        value: [reason],
      });
      expect(saved.status).toBe(200);
      expect(
        ((await saved.json()) as FollowThroughResponse).plan,
      ).toMatchObject({ steps: [step], premortem: [reason] });
    } finally {
      room.socket.close();
    }
  });
});
