// 「誰が・いつ・どの操作をできるか」の一覧。RoomDO の入口で断る決まりを、操作 1 つずつ固定する。
// 操作を足したら client-messages.fixture.ts に見本が要り（型で落ちる）、ここの一覧にも行が要る。
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientMessageSchema } from "../../contracts/client-messages";
import type { RoomPhase } from "../../contracts/phase";
import { PHASE_NUMBERS, type StepKind } from "../../contracts/room-flow";
import type {
  ClientMessage,
  ServerMessage,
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
import { listMembers } from "./members";
import {
  getBoardMutationForbiddenMessage,
  isBoardMutation,
} from "./message-rules";
import { moveRevisions } from "./move-operations";
import { insertNote } from "./notes";
import { getPhaseRevision, savePhase } from "./phase-store";
import { saveSharingState } from "./sharing-state";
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
/** 見本の中の、付箋・シールなど 2 つ目の物の ID。 */
const SECOND_NOTE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddd01";
const PRIVATE_TEXT = "架空の非公開の下書き";

const sockets: RoomSocket[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const socket of sockets.splice(0)) socket.close();
});

type Bench = {
  sql: SqlStorage;
  /** つかんでいる付箋など、接続に残る印を外す。 */
  letGo: () => void;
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
      letGo: () => {
        const { userId, sessionExpiresAt } = ws.deserializeAttachment();
        ws.serializeAttachment({ userId, sessionExpiresAt });
      },
      send: async (message) => {
        replies = [];
        await room.webSocketMessage(ws, JSON.stringify(message));
        return replies;
      },
    });
  });
}

function isRefusal(reply: ServerMessage): boolean {
  return (
    reply.type === "error" ||
    ("status" in reply && reply.status === "rejected") ||
    ("accepted" in reply && !reply.accepted)
  );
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
    // つかむ・動かし始める・決選投票が通ったときに書かれる物。
    "used_note_drag_ids",
    "note_move_locks",
    "advance_notice",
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

  const TARGETING = CLIENT_MESSAGE_TYPES.filter((type) =>
    JSON.stringify(sampleMessage(type)).includes(SAMPLE_NOTE_ID),
  );

  /** 共有した付箋でも、書いた本人だけができる操作。 */
  const OWN_ONLY: readonly MessageType[] = [
    "note:publish",
    "note:unpublish",
    "note:delete",
  ];
  /** 先に別の操作が要る・何も保存しないので、下の対照に出てこない操作。個別のテストが確かめる。 */
  const NEEDS_PRIOR_OPERATION: readonly MessageType[] = [
    "adoption-focus:update",
    "note:drag:end",
    "note:drag:move",
    "note:move:inverse",
    "note:undelete",
  ];

  /** 付箋の持ち主と公開範囲だけが違い、ほかの条件（版・発表の番・シール・2 枚目の付箋）はそろえた盤面。 */
  function arrange(
    sql: SqlStorage,
    phase: RoomPhase,
    type: MessageType,
    target: { authorId: string; visibility: "private" | "shared" },
  ): void {
    for (const table of [
      ...CONTENT_TABLES,
      "note_votes",
      "note_move_operations",
      "note_share_operations",
    ])
      sql.exec(`DELETE FROM ${table}`);
    savePhase(sql, phase);
    runTimer(sql);
    saveSharingState(sql, {
      revision: crypto.randomUUID(),
      order: listMembers(sql).filter(({ userId }) => userId === OTHER.sub),
      status: "active",
      currentIndex: 0,
      results: [],
      durationMs: 180_000,
      startsAt: null,
    });
    const notePhase = phase.kind === "step" ? phase.phase : 3;
    const shared = { authorId: AUTHOR.sub, visibility: "shared" } as const;
    for (const [id, note] of [
      [SAMPLE_NOTE_ID, target],
      [SECOND_NOTE_ID, shared],
    ] as const)
      insertNote(sql, {
        id,
        author_id: note.authorId,
        content: id === SAMPLE_NOTE_ID ? PRIVATE_TEXT : "架空の 2 枚目",
        visibility: note.visibility,
        color: "yellow",
        font_size: 14,
        x: 10,
        y: 10,
        stack_order: 0,
        phase: notePhase,
        excluded: type === "note:restore" && id === SAMPLE_NOTE_ID,
        created_at: "2026-12-08T00:00:00.000Z",
        updated_at: "2026-12-08T00:00:00.000Z",
      });
    // 貼ったシールを動かす・はがす操作には、送る本人のシールが要る。
    if (/^note:vote-(sticker:move|remove|reset)$/.test(type))
      sql.exec(
        "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES(?,?,?,'objective',0.1,0.1,'2026-12-08T00:00:00.000Z')",
        SECOND_NOTE_ID,
        SAMPLE_NOTE_ID,
        OTHER.sub,
      );
    if (type === "branch:disconnect")
      sql.exec(
        "INSERT INTO board_branches(child_note_id,parent_note_id,created_at) VALUES(?,?,0)",
        SAMPLE_NOTE_ID,
        SECOND_NOTE_ID,
      );
    // 非公開の付箋が採用されていることは無いので、取り消す決定は共有の付箋のときだけ置く。
    if (type === "decision:clear" && target.visibility === "shared")
      sql.exec(
        "INSERT INTO decisions(phase,note_id,decided_by,decided_at,note_content) VALUES(?,?,?,'2026-12-08T00:00:00.000Z','架空の決定')",
        notePhase,
        SAMPLE_NOTE_ID,
        AUTHOR.sub,
      );
  }

  /** 版と operation ID を今の盤面に合わせた見本。古い版や再送として断られると、持ち主の判定まで届かない。 */
  function currentMessage(
    sql: SqlStorage,
    phase: RoomPhase,
    type: MessageType,
  ): ClientMessage {
    const message: Record<string, unknown> = { ...sampleMessage(type) };
    if ("operationId" in message) message.operationId = crypto.randomUUID();
    const expectedPhaseRevision = getPhaseRevision(sql);
    if ("expectedPhaseRevision" in message)
      message.expectedPhaseRevision = expectedPhaseRevision;
    if ("expectedPhase" in message)
      Object.assign(message, {
        expectedPhase: phase,
        expectedRevision: expectedPhaseRevision,
      });
    if (type === "note:publish" || type === "note:unpublish")
      Object.assign(message, {
        expectedPhaseRevision,
        expectedPositionRevision: 0,
        expectedVisibilityRevision: 0,
      });
    if (type === "note:move:start") {
      const { groupRevision, mapRevision } = moveRevisions(sql);
      Object.assign(message, {
        expectedGroupRevision: groupRevision,
        expectedMapRevision: mapRevision,
      });
    }
    return message as ClientMessage;
  }

  it("付箋を指すどの操作も、どの工程でも、付箋を変えず、本文も返さない", async () => {
    await asOther(async ({ sql, letGo, send }) => {
      for (const phase of PLACES)
        for (const type of TARGETING) {
          letGo();
          arrange(sql, phase, type, {
            authorId: AUTHOR.sub,
            visibility: "private",
          });
          const before = dump(sql, CONTENT_TABLES);
          const replies = await send(currentMessage(sql, phase, type));
          const place = `${type} @ ${JSON.stringify(phase)}`;
          expect(JSON.stringify(replies), place).not.toContain(PRIVATE_TEXT);
          // 通った返事も返さない（決定の無い盤面での取り消しは「決定なし」を知らせ直すだけ）。
          if (type !== "decision:clear")
            expect(
              replies.filter((reply) => !isRefusal(reply)),
              place,
            ).toEqual([]);
          expect(dump(sql, CONTENT_TABLES), place).toBe(before);
        }
    });
  }, 60_000);

  // 上の検査が、公開範囲とは別の理由（古い版・発表の番など）で断られて空振りしていないことの対照。
  it("同じ盤面で、さわってよい付箋なら、操作は少なくとも 1 つの工程で通る", async () => {
    const passed = new Set<MessageType>();
    await asOther(async ({ sql, letGo, send }) => {
      for (const phase of PLACES)
        for (const type of TARGETING) {
          letGo();
          arrange(sql, phase, type, {
            authorId: OWN_ONLY.includes(type) ? OTHER.sub : AUTHOR.sub,
            visibility: type === "note:publish" ? "private" : "shared",
          });
          const before = dump(sql);
          const replies = await send(currentMessage(sql, phase, type));
          if (!replies.some(isRefusal) && dump(sql) !== before)
            passed.add(type);
        }
    });
    expect(TARGETING.filter((type) => !passed.has(type)).sort()).toEqual(
      NEEDS_PRIOR_OPERATION,
    );
  }, 60_000);
});
