// 「誰が・いつ・どの操作をできるか」の一覧。RoomDO の入口で断る決まりを、操作 1 つずつ固定する。
// 操作を足したら client-messages.fixture.ts に見本が要り（型で落ちる）、ここの一覧にも行が要る。
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import { PHASE_NUMBERS, type StepKind } from "../../contracts/room-flow";
import {
  type ClientMessage,
  ClientMessageSchema,
  type ServerMessage,
} from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  type RoomSocket,
  runInRoomDO,
} from "../test-helpers";
import {
  CLIENT_MESSAGE_TYPES,
  SAMPLE_NOTE_ID,
  sampleMessage,
} from "./client-messages.fixture";
import { insertNote } from "./notes";
import {
  getBoardMutationForbiddenMessage,
  isBoardMutation,
  savePhase,
} from "./phase";
import { saveTimerState } from "./timer";

type MessageType = ClientMessage["type"];

const AUTHOR = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "author@test.example",
  name: "書いた人",
};
const OTHER = {
  sub: "22222222-2222-4222-8222-222222222222",
  email: "other@test.example",
  name: "ほかの人",
};
const PRIVATE_TEXT = "架空の非公開の下書き";

const sockets: RoomSocket[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const socket of sockets.splice(0)) socket.close();
});

type Bench = {
  sql: SqlStorage;
  /** ほかの人の接続から送り、その接続に返った応答だけを返す。 */
  send: (message: ClientMessage) => Promise<ServerMessage[]>;
};

async function asOther(run: (bench: Bench) => Promise<void>): Promise<void> {
  const { roomId, inviteCode } = await createRoomAs(AUTHOR);
  await joinRoomAs(OTHER, inviteCode);
  for (const user of [AUTHOR, OTHER]) {
    const socket = await connectRoomAs(user, roomId);
    sockets.push(socket);
    await socket.next();
  }
  await runInRoomDO(roomId, async (room, state) => {
    const ws = state
      .getWebSockets()
      .find((each) => each.deserializeAttachment().userId === OTHER.sub);
    if (!ws) throw new Error("テスト用の接続がありません");
    let replies: ServerMessage[] = [];
    vi.spyOn(ws, "send").mockImplementation((data) => {
      replies.push(JSON.parse(String(data)) as ServerMessage);
    });
    await run({
      sql: state.storage.sql,
      send: async (message) => {
        replies = [];
        await room.webSocketMessage(ws, JSON.stringify(message));
        return replies;
      },
    });
  });
}

function runTimer(sql: SqlStorage): void {
  saveTimerState(sql, {
    status: "running",
    endsAt: Date.now() + 600_000,
    durationMs: 600_000,
  });
}

function dump(sql: SqlStorage, tables?: readonly string[]): string {
  const names =
    tables ??
    sql
      .exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .toArray()
      .map(({ name }) => String(name))
      .filter((name) => !name.startsWith("_cf_"));
  return JSON.stringify(
    names.map((name) => [name, sql.exec(`SELECT * FROM "${name}"`).toArray()]),
  );
}

describe("操作の見本", () => {
  it("参加者が送れる操作のすべてに、形の正しい見本が 1 つずつある", () => {
    expect([...CLIENT_MESSAGE_TYPES].sort()).toEqual(
      ClientMessageSchema.options
        .map((option) => option.shape.type.value)
        .sort(),
    );
    for (const type of CLIENT_MESSAGE_TYPES)
      expect(
        ClientMessageSchema.safeParse(sampleMessage(type)).success,
        type,
      ).toBe(true);
  });
});

describe("参加していない人の操作", () => {
  // 結果の照会と逆操作だけは、存在も中身も明かさない専用の終わりを返す。
  const TERMINAL_REPLIES: Partial<Record<MessageType, object>> = {
    "note:share:status": { type: "note:share:result", status: "unknown" },
    "note:move:status": { type: "note:move:result", status: "unknown" },
    "note:move:inverse": {
      type: "note:move:result",
      status: "rejected",
      reason: "ルームに参加していません。",
    },
  };

  it("どの操作も断り、保存した状態を何も変えない", async () => {
    await asOther(async ({ sql, send }) => {
      savePhase(sql, { kind: "step", phase: 1, step: 2 });
      runTimer(sql);
      sql.exec("DELETE FROM members WHERE user_id=?", OTHER.sub);
      const before = dump(sql);
      for (const type of CLIENT_MESSAGE_TYPES) {
        const replies = await send(sampleMessage(type));
        expect(replies, type).toEqual([
          expect.objectContaining(
            TERMINAL_REPLIES[type] ?? {
              type: "error",
              code: "forbidden",
              message: "ルームに参加していません。",
            },
          ),
        ]);
      }
      expect(dump(sql)).toBe(before);
    });
  });
});

describe("終わったルームでの操作", () => {
  // 結果の照会・逆操作・完了の押し直しは、入口ではなくそれぞれの処理が答える。
  const ANSWERED_BY_HANDLER: readonly MessageType[] = [
    "note:move:inverse",
    "note:move:status",
    "note:share:status",
    "outcome:publish",
  ];

  it("照会・逆操作・完了の押し直しのほかは、参加者でも断り、保存した状態を変えない", async () => {
    await asOther(async ({ sql, send }) => {
      savePhase(sql, { kind: "step", phase: 1, step: 2 });
      runTimer(sql);
      sql.exec("UPDATE shared_outcome_identity SET disbanded=1 WHERE id=1");
      const before = dump(sql);
      for (const type of CLIENT_MESSAGE_TYPES) {
        if (ANSWERED_BY_HANDLER.includes(type)) continue;
        const replies = await send(sampleMessage(type));
        expect(replies, type).toEqual([
          expect.objectContaining({
            type: "error",
            code: "forbidden",
            message: "完了したルームは変更できません。",
          }),
        ]);
      }
      expect(dump(sql)).toBe(before);
    });
  });
});

describe("盤面を変える操作を受ける場所", () => {
  type Place = `${1 | 2 | 3}-${StepKind}` | "free" | "lobby";
  const PLACES: [Place, RoomPhase][] = [
    ["lobby", { kind: "lobby" }],
    ["free", { kind: "free" }],
    ...PHASE_NUMBERS.flatMap((phase) =>
      (["write", "share", "group", "map", "vote", "decide"] as const).map(
        (stepKind): [Place, RoomPhase] => [
          `${phase}-${stepKind}`,
          { kind: "step", phase, step: 1, stepKind } as RoomPhase,
        ],
      ),
    ),
  ];
  const every = (...kinds: StepKind[]): Place[] =>
    PHASE_NUMBERS.flatMap((phase) =>
      kinds.map((kind): Place => `${phase}-${kind}`),
    );
  const MOVE: Place[] = [
    "free",
    ...every("share", "group", "map", "decide"),
    "2-vote",
  ];
  const VOTE = every("vote");

  // 盤面を変える操作と、受ける場所。ここに無い操作は、盤面を変えない操作として扱う。
  const ALLOWED: Partial<Record<MessageType, Place[]>> = {
    "note:create": ["free", ...every("write")],
    "note:update-content": ["free", ...every("write", "share")],
    "note:update-font-size": ["free", ...every("write", "share")],
    "note:delete": ["free", ...every("write")],
    "note:undelete": ["free"],
    "note:duplicate": ["free"],
    "note:publish": every("share"),
    "note:unpublish": every("share"),
    "note:move": MOVE,
    "note:move:start": MOVE,
    "note:move:preview": MOVE,
    "note:move:commit": MOVE,
    "note:move:inverse": MOVE,
    "note:bring-to-front": MOVE,
    "note:drag:start": MOVE,
    "note:drag:move": MOVE,
    "note:drag:end": MOVE,
    "note:vote": VOTE,
    "note:vote-reset": VOTE,
    "note:vote-remove": ["free", ...VOTE],
    "note:vote-sticker:add": ["free", ...VOTE],
    "note:vote-sticker:move": ["free", ...VOTE],
    "note:vote-sticker:remove": ["free", ...VOTE],
    "note:exclude": every("decide"),
    "note:restore": every("decide"),
    "note:bulk-exclude": every("decide"),
    "note:bulk-restore": every("decide"),
    "note:decide": ["free", ...every("decide")],
    "decision:clear": ["free", ...every("decide")],
    "group:create": ["free", ...every("group")],
    "group:update-name": ["free", ...every("group")],
    "group:delete": ["free"],
    "group:auto:apply": ["free", ...every("group")],
    "group:arrange": ["free", ...every("group")],
    "demo:notes:add": every("group"),
    "idea-map:resize": ["3-share", ...every("map")],
    "stroke:add": ["free"],
    "stroke:delete": ["free"],
    "stroke:erase": ["free"],
    "stroke:restore": ["free"],
    "shape:add": ["free"],
    "shape:update": ["free"],
    "shape:delete": ["free"],
    "shape:restore": ["free"],
    "image:place": ["free"],
    "image:delete": ["free"],
    "image:undelete": ["free"],
    "branch:grow": ["free"],
    "branch:connect": ["free"],
    "branch:disconnect": ["free"],
  };

  it("盤面を変える操作は、この一覧に載せたものだけ", () => {
    expect(
      CLIENT_MESSAGE_TYPES.filter((type) =>
        isBoardMutation(sampleMessage(type)),
      ).sort(),
    ).toEqual(Object.keys(ALLOWED).sort());
  });

  it("盤面を変える操作は、一覧の場所だけで受ける", () => {
    for (const type of CLIENT_MESSAGE_TYPES) {
      const accepted = PLACES.filter(
        ([, phase]) =>
          getBoardMutationForbiddenMessage(phase, sampleMessage(type)) === null,
      ).map(([place]) => place);
      const expected = ALLOWED[type] ?? PLACES.map(([place]) => place);
      expect([...accepted].sort(), type).toEqual([...expected].sort());
    }
  });

  it("タイマーが止まっている間は、盤面を変える操作を断る（文字の大きさと 2 軸の大きさは除く）", async () => {
    await asOther(async ({ sql, send }) => {
      savePhase(sql, { kind: "step", phase: 2, step: 1 });
      const before = dump(sql, ["notes", "room_state"]);
      for (const type of Object.keys(ALLOWED) as MessageType[]) {
        // 逆操作は専用の結果で断る（move-operations.spec.ts）。
        if (type === "note:move:inverse") continue;
        const stopped =
          type !== "note:update-font-size" && type !== "idea-map:resize";
        const replies = await send(sampleMessage(type));
        const text = JSON.stringify(replies);
        expect(text.includes("タイマーが動作していないため"), type).toBe(
          stopped,
        );
      }
      expect(dump(sql, ["notes", "room_state"])).toBe(before);
    });
  });

  it("採用を確定した後は、付箋の移動と取り消しのほかは断る", async () => {
    await asOther(async ({ sql, send }) => {
      savePhase(sql, { kind: "step", phase: 1, step: 5 });
      runTimer(sql);
      sql.exec(
        "INSERT INTO decisions(phase,note_id,decided_by,decided_at,note_content) VALUES(1,?,?,'2026-12-08T00:00:00.000Z','架空の決定')",
        "cccccccc-cccc-4ccc-8ccc-cccccccccc99",
        AUTHOR.sub,
      );
      const passes: readonly MessageType[] = [
        "decision:clear",
        "note:move",
        "note:move:start",
        "note:move:preview",
        "note:move:commit",
        "note:move:inverse",
        "note:bring-to-front",
        "note:drag:start",
        "note:drag:move",
        "note:drag:end",
      ];
      for (const type of Object.keys(ALLOWED) as MessageType[]) {
        const replies = await send(sampleMessage(type));
        expect(
          JSON.stringify(replies).includes(
            "採用確定後はボードを変更できません。",
          ),
          type,
        ).toBe(!passes.includes(type));
      }
      expect(
        sql.exec("SELECT note_content FROM decisions").one().note_content,
      ).toBe("架空の決定");
    });
  });
});

describe("ほかの人の非公開の付箋への操作", () => {
  const CONTENT_TABLES = [
    "notes",
    "note_appearances",
    "note_vote_stickers",
    "note_comments",
    "groups",
    "decisions",
    "board_branches",
    "deleted_notes",
  ] as const;
  const PLACES: RoomPhase[] = [
    { kind: "free" },
    ...PHASE_NUMBERS.flatMap((phase) =>
      Array.from(
        { length: 5 },
        (_, index) => ({ kind: "step", phase, step: index + 1 }) as RoomPhase,
      ),
    ),
  ];

  it("付箋を指すどの操作も、どの工程でも、付箋を変えず、本文も返さない", async () => {
    const targeting = CLIENT_MESSAGE_TYPES.filter((type) =>
      JSON.stringify(sampleMessage(type)).includes(SAMPLE_NOTE_ID),
    );
    expect(targeting.length).toBeGreaterThan(25);
    await asOther(async ({ sql, send }) => {
      for (const phase of PLACES) {
        savePhase(sql, phase);
        runTimer(sql);
        sql.exec("DELETE FROM notes");
        insertNoteOnce(sql, phase.kind === "step" ? phase.phase : 3);
        const before = dump(sql, CONTENT_TABLES);
        for (const type of targeting) {
          const replies = await send(sampleMessage(type));
          const place = `${type} @ ${JSON.stringify(phase)}`;
          expect(JSON.stringify(replies), place).not.toContain(PRIVATE_TEXT);
          expect(dump(sql, CONTENT_TABLES), place).toBe(before);
        }
      }
    });
  }, 30_000);

  function insertNoteOnce(sql: SqlStorage, phase: number): void {
    sql.exec("DELETE FROM note_appearances");
    insertNote(sql, {
      id: SAMPLE_NOTE_ID,
      author_id: AUTHOR.sub,
      content: PRIVATE_TEXT,
      visibility: "private",
      color: "yellow",
      font_size: 14,
      x: 10,
      y: 10,
      stack_order: 0,
      phase,
      excluded: false,
      created_at: "2026-12-08T00:00:00.000Z",
      updated_at: "2026-12-08T00:00:00.000Z",
    });
  }
});
