import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../contracts/room-protocol";
import { runInRoomDO } from "../test-helpers";
import type { HandlerCtx } from "./handler-context";
import { savePhase } from "./phase-store";
import {
  toWordSwapParts,
  WORD_SWAPS_ATTEMPTS_PER_PROBLEM,
  WORD_SWAPS_TIMEOUT_MS,
  type WordSwapGenerator,
  WordSwapService,
} from "./word-swaps";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const REQUEST = "55555555-5555-4555-8555-555555555555";
const PROBLEM = "昼休みの列が長い";
const OUTPUT = {
  slots: [
    { kind: "what", word: "列", swaps: ["会計", "席さがし", "返却"] },
    { kind: "when", word: "昼休み", swaps: ["雨の日", "試験の前", "朝"] },
  ],
};
const PARTS = [
  { kind: "when", words: ["昼休み", "雨の日", "試験の前", "朝"] },
  { text: "の" },
  { kind: "what", words: ["列", "会計", "席さがし", "返却"] },
  { text: "が長い" },
];
const making = () => vi.fn<WordSwapGenerator>(async () => OUTPUT);

type Harness = {
  sql: SqlStorage;
  replies: { userId: string; message: ServerMessage }[];
  // 新しく動き出した RoomDO と同じく、控えの無いサービスに替える。
  restart: () => void;
  open: (userId?: string, allowed?: () => boolean) => Promise<void>;
};

async function setup(
  name: string,
  generate: WordSwapGenerator | null,
  test: (h: Harness) => Promise<void>,
) {
  await runInRoomDO(name, async (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO members(user_id) VALUES (?1), (?2)", A, B);
    savePhase(sql, { kind: "step", phase: 2, step: 1 });
    decide(sql, PROBLEM);
    const replies: Harness["replies"] = [];
    const pending: Promise<unknown>[] = [];
    const build = () =>
      new WordSwapService({
        sql,
        generate,
        waitUntil: (promise) => pending.push(promise),
      });
    let service = build();
    await test({
      sql,
      replies,
      restart: () => {
        service = build();
      },
      open: async (userId = A, allowed = () => true) => {
        service.open(
          {
            sql,
            userId,
            reply: (message: ServerMessage) =>
              replies.push({ userId, message }),
            authorizeMutation: allowed,
          } as unknown as HandlerCtx,
          { type: "word-swaps:open", requestId: REQUEST },
        );
        await Promise.all(pending);
      },
    });
  });
}

function decide(sql: SqlStorage, problem: string) {
  sql.exec("DELETE FROM decisions WHERE phase = 1");
  sql.exec(
    `INSERT INTO decisions(phase, note_id, note_content, note_color, note_font_size, decided_by, decided_at)
     VALUES(1, ?1, ?2, 'yellow', 16, ?3, '2027-01-01T00:00:00.000Z')`,
    REQUEST,
    problem,
    A,
  );
}

const ready = {
  type: "word-swaps:result",
  requestId: REQUEST,
  status: "ready",
  parts: PARTS,
};
const failed = (retryable: boolean) => ({
  type: "word-swaps:result",
  requestId: REQUEST,
  status: "failed",
  retryable,
});

describe("言葉をつまむ", () => {
  it("決めた課題の文だけを AI に渡し、頼んだ人だけに返す", async () => {
    const generate = making();
    await setup("word-swaps-ask", generate, async (h) => {
      await h.open(A);
      expect(generate).toHaveBeenCalledExactlyOnceWith(PROBLEM);
      expect(h.replies).toEqual([{ userId: A, message: ready }]);
    });
  });

  it("一度できた言葉は、ほかの人が開いても、ルームが動き直しても、作り直さない", async () => {
    const generate = making();
    await setup("word-swaps-keep", generate, async (h) => {
      await Promise.all([h.open(A), h.open(B)]);
      h.restart();
      await h.open(B);
      expect(generate).toHaveBeenCalledOnce();
      expect(h.replies.map(({ message }) => message)).toEqual([
        ready,
        ready,
        ready,
      ]);
    });
  });

  it("課題を決め直したら、新しい課題の言葉を作り、前の課題の結果は残す", async () => {
    const generate = making();
    await setup("word-swaps-redecide", generate, async (h) => {
      await h.open();
      decide(h.sql, "昼休みの列に並びたくない");
      await h.open();
      decide(h.sql, PROBLEM);
      await h.open();
      expect(generate.mock.calls).toEqual([
        [PROBLEM],
        ["昼休みの列に並びたくない"],
      ]);
      expect(h.replies[2].message).toEqual(ready);
    });
  });

  it("失敗したら人がもう一度頼めて、上限を超えたら AI を呼ばない", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const generate = vi.fn<WordSwapGenerator>(async () => {
      throw new Error("AI が止まっている");
    });
    await setup("word-swaps-limit", generate, async (h) => {
      for (let i = 0; i <= WORD_SWAPS_ATTEMPTS_PER_PROBLEM; i += 1)
        await h.open();
      expect(generate).toHaveBeenCalledTimes(WORD_SWAPS_ATTEMPTS_PER_PROBLEM);
      expect(h.replies.map(({ message }) => message)).toEqual([
        failed(true),
        failed(true),
        failed(false),
        failed(false),
      ]);
    });
  });

  it("遅いときは待たせずに失敗と返し、後から届いた結果は次に頼んだときに出す", async () => {
    vi.useFakeTimers();
    try {
      let finish: (output: unknown) => void = () => {};
      const generate = vi.fn<WordSwapGenerator>(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      await setup("word-swaps-late", generate, async (h) => {
        const opening = h.open();
        await vi.advanceTimersByTimeAsync(WORD_SWAPS_TIMEOUT_MS);
        await opening;
        expect(h.replies[0].message).toEqual(failed(true));
        finish(OUTPUT);
        await vi.advanceTimersByTimeAsync(0);
        await h.open();
        expect(h.replies[1].message).toEqual(ready);
        expect(generate).toHaveBeenCalledOnce();
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("待つ間に外された人・接続の認可を失った人には返さず、消したルームの言葉を書き戻さない", async () => {
    let finish: (output: unknown) => void = () => {};
    const generate: WordSwapGenerator = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    await setup("word-swaps-gone", generate, async (h) => {
      let allowed = true;
      const opening = Promise.all([h.open(A), h.open(B, () => allowed)]);
      h.sql.exec("DELETE FROM members WHERE user_id = ?1", A);
      allowed = false;
      h.sql.exec("DELETE FROM word_swaps");
      finish(OUTPUT);
      await opening;
      expect(h.replies).toEqual([]);
      expect(h.sql.exec("SELECT * FROM word_swaps").toArray()).toEqual([]);
    });
  });

  it("残した言葉が読めないときは、残りの回数の中で作り直す", async () => {
    const generate = making();
    await setup("word-swaps-broken", generate, async (h) => {
      for (const broken of ["{", "[]"]) {
        await h.open();
        h.sql.exec("UPDATE word_swaps SET parts_json = ?1", broken);
      }
      await h.open();
      expect(generate).toHaveBeenCalledTimes(3);
      expect(h.replies.map(({ message }) => message)).toEqual([
        ready,
        ready,
        ready,
      ]);
    });
  });

  it("参加者でない人・2-1 でないとき・AI を止めた環境では、AI に何も渡さない", async () => {
    const generate = making();
    await setup("word-swaps-denied", generate, async (h) => {
      await h.open("99999999-9999-4999-8999-999999999999");
      expect(h.replies).toEqual([]);
      for (const phase of [
        { kind: "step", phase: 1, step: 1 },
        { kind: "step", phase: 2, step: 2 },
        { kind: "free" },
      ] as const) {
        savePhase(h.sql, phase);
        await h.open();
      }
      expect(h.replies.map(({ message }) => message)).toEqual(
        Array.from({ length: 3 }, () => failed(false)),
      );
      expect(generate).not.toHaveBeenCalled();
    });
    await setup("word-swaps-no-ai", null, async (h) => {
      await h.open();
      expect(h.replies[0].message).toEqual(failed(false));
    });
  });
});

describe("AI の答えを課題の文に当てはめる", () => {
  it("文に無い言葉・重なる言葉・足りない入れ替えは捨て、つなげると元の文に戻る", () => {
    for (const extra of [
      { kind: "who", word: "学生", swaps: ["先生", "店の人", "家族"] },
      { kind: "who", word: "休み", swaps: ["朝", "夜", "昼"] },
    ])
      expect(
        toWordSwapParts(PROBLEM, { slots: [...OUTPUT.slots, extra] }),
      ).toEqual(PARTS);
  });

  it("どこを指すか決まらない言葉・英単語の一部は選ばない", () => {
    const swaps = ["family", "club", "class"];
    expect(() =>
      toWordSwapParts("学生食堂で学生が並ぶ", {
        slots: [{ kind: "who", word: "学生", swaps }],
      }),
    ).toThrow();
    expect(
      toWordSwapParts("Our teammates forget the team rules", {
        slots: [{ kind: "who", word: "team", swaps }],
      }),
    ).toEqual([
      { text: "Our teammates forget the " },
      { kind: "who", words: ["team", ...swaps] },
      { text: " rules" },
    ]);
  });

  it("入れ替える言葉の終わりの「の」「に」が文の助詞と重なるときは、1 つにする", () => {
    expect(
      toWordSwapParts("週末の部屋で、夜に本を読めない", {
        slots: [
          {
            kind: "when",
            word: "週末",
            swaps: ["雨の日の", "連休", "落としもの"],
          },
          { kind: "what", word: "夜", swaps: ["早朝に", "食後", "移動中に"] },
        ],
      }),
    ).toEqual([
      { kind: "when", words: ["週末", "雨の日", "連休", "落としもの"] },
      { text: "の部屋で、" },
      { kind: "what", words: ["夜", "早朝", "食後", "移動中"] },
      { text: "に本を読めない" },
    ]);
  });

  it("「に」「の」が言葉の一部なら削らず、「子どもの」の助詞は外す", () => {
    const swapped = (sentence: string, word: string, swaps: string[]) =>
      toWordSwapParts(sentence, { slots: [{ kind: "what", word, swaps }] })[0];
    expect(
      swapped("えびに当たるのが怖い", "えび", ["かに", "毛がに", "生うに"]),
    ).toEqual({ kind: "what", words: ["えび", "かに", "毛がに", "生うに"] });
    expect(
      swapped("学生の荷物が多い", "学生", ["子どもの", "旅行者の", "くだもの"]),
    ).toEqual({
      kind: "what",
      words: ["学生", "子ども", "旅行者", "くだもの"],
    });
  });

  it("使える言葉が 1 つも無ければ失敗にする", () => {
    for (const slots of [
      [],
      [{ kind: "who", word: "学生", swaps: ["先生", "店の人", "家族"] }],
      [{ kind: "what", word: "列", swaps: ["列", "会計", "会計"] }],
      [{ kind: "what", word: " ", swaps: ["会計", "席さがし", "返却"] }],
    ])
      expect(() => toWordSwapParts(PROBLEM, { slots })).toThrow();
  });
});
