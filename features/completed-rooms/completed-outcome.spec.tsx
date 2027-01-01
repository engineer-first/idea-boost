import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CompletedSceneKind } from "@/contracts/completed-rooms";
import {
  completedRoomDeletedFixture,
  completedRoomFixture,
  completedSceneBoardFixture,
} from "@/contracts/completed-rooms.fixture";
import {
  followThroughResponseFixture,
  withFollowThroughFetch,
} from "@/contracts/outcome-follow-through.fixture";
import { roomWritingStorageKey } from "@/lib/room-client/room-writing-storage";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { CompletedOutcome } from "./completed-outcome";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const translators = new Map<string, unknown>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) => {
      // フックの依存配列に入れても再実行が続かないよう、言語と名前空間ごとに同じ関数を返す。
      const key = `${language.value}:${namespace ?? ""}`;
      const cached = translators.get(key);
      if (cached) return cached;
      const translator = actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
        onError: (error) => {
          throw error;
        },
      });
      translators.set(key, translator);
      return translator;
    },
  };
});

afterEach(() => {
  language.value = "ja";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it.each([401, 404])(
  "詳細の%sは本人確認・保存期限の説明を表示する",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi.fn().mockResolvedValue(Response.json({}, { status })),
      ),
    );
    render(<CompletedOutcome roomId={completedRoomFixture().roomId} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      status === 401
        ? "本人情報を確認できないため、成果を表示できません。成果を残したときと同じブラウザで開いてください。"
        : "保存期限が過ぎたか、この成果を閲覧できる本人ではありません。",
    );
    expect(alert).not.toHaveTextContent(/ログイン|Google|アカウント/);
  },
);
it("盤面に入らず成果を開いたときも、そのルームの書きかけを消す", async () => {
  const room = completedRoomFixture();
  const draftKey = roomWritingStorageKey("composer:v1", "user", room.roomId);
  sessionStorage.setItem(draftKey, "書きかけ");
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(vi.fn().mockResolvedValue(Response.json(room))),
  );
  render(<CompletedOutcome roomId={room.roomId} />);
  await screen.findByRole("button", { name: "検討の経緯を見る" });
  expect(sessionStorage.getItem(draftKey)).toBeNull();
});
it("管理者が消した成果は、消したことと日付を出し、再取得を出さない", async () => {
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi
        .fn()
        .mockResolvedValue(
          Response.json(completedRoomDeletedFixture(), { status: 410 }),
        ),
    ),
  );
  render(<CompletedOutcome roomId={completedRoomFixture().roomId} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "この成果は、管理者が削除しました（2026年12月1日）。",
  );
  expect(
    screen.queryByRole("button", { name: "再取得" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "過去の成果の一覧へ" }),
  ).toBeInTheDocument();
});
it("場面を開いたときに管理者が消していたら、本文を隠して消したことを出す", async () => {
  const room = completedRoomFixture();
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(room))
        .mockResolvedValueOnce(
          Response.json(completedRoomDeletedFixture(), { status: 410 }),
        ),
    ),
  );
  render(<CompletedOutcome roomId={room.roomId} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "検討の経緯を見る" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "この成果は、管理者が削除しました（2026年12月1日）。",
  );
  expect(screen.queryByText(room.idea)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "再取得" }),
  ).not.toBeInTheDocument();
});
it.each([401, 404])(
  "%d のときは、押しても結果の変わらない再取得を出さない",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi.fn().mockResolvedValue(Response.json({}, { status })),
      ),
    );
    render(<CompletedOutcome roomId={completedRoomFixture().roomId} />);
    await screen.findByRole("alert");
    expect(
      screen.queryByRole("button", { name: "再取得" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "過去の成果の一覧へ" }),
    ).toBeInTheDocument();
  },
);
it.each([401, 404])(
  "場面の%sは本文と出力を隠し同じ説明を表示する",
  async (status) => {
    const room = completedRoomFixture();
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi
          .fn()
          .mockResolvedValueOnce(Response.json(room))
          .mockResolvedValueOnce(Response.json({}, { status })),
      ),
    );
    render(<CompletedOutcome roomId={room.roomId} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "検討の経緯を見る" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      status === 401
        ? "本人情報を確認できないため、成果を表示できません。成果を残したときと同じブラウザで開いてください。"
        : "保存期限が過ぎたか、この成果を閲覧できる本人ではありません。",
    );
    expect(alert).not.toHaveTextContent(/ログイン|Google|アカウント/);
    expect(
      screen.queryByRole("button", { name: "成果をコピー" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "テキストを保存" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(room.idea)).not.toBeInTheDocument();
  },
);
const JAPANESE = /[ぁ-んァ-ン一-龥]/;
it.each([
  [401, "We can’t confirm who you are"],
  [404, "The viewing period has ended"],
  [500, "Couldn’t load these results. Please try “Retry”."],
])(
  "英語表示では、詳細の取得に失敗した %s の説明を英語で出す",
  async (status, text) => {
    language.value = "en";
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi.fn().mockResolvedValue(Response.json({}, { status })),
      ),
    );
    render(<CompletedOutcome roomId={completedRoomFixture().roomId} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(text);
    expect(alert).not.toHaveTextContent(JAPANESE);
  },
);
it("通信に失敗したときは、ブラウザの英語のエラー文をそのまま出さず、再取得を促す", async () => {
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    ),
  );
  render(<CompletedOutcome roomId={completedRoomFixture().roomId} />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "成果を取得できませんでした。再取得をお試しください。",
  );
  expect(screen.getByRole("button", { name: "再取得" })).toBeInTheDocument();
});
it("英語表示では、場面の取得に失敗した説明を英語で出す", async () => {
  language.value = "en";
  const room = completedRoomFixture();
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(room))
        .mockResolvedValueOnce(Response.json({}, { status: 500 })),
    ),
  );
  render(<CompletedOutcome roomId={room.roomId} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "See how you got here" }),
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Couldn’t load this moment.");
  expect(alert).not.toHaveTextContent(JAPANESE);
});
it("読み込んだ次の一歩を、成果をコピーした文の次に試すことに入れる", async () => {
  const room = completedRoomFixture();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  vi.stubGlobal("fetch", (input: RequestInfo | URL) =>
    Promise.resolve(
      Response.json(
        String(input).includes("/follow-through")
          ? followThroughResponseFixture()
          : room,
      ),
    ),
  );
  render(<CompletedOutcome roomId={room.roomId} />);
  const copy = await screen.findByRole("button", { name: "成果をコピー" });
  // 次の一歩は成果と別に読むので、読み終えるまで押し直す。
  await waitFor(async () => {
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls.at(-1)?.[0]).toContain("山田");
  });
  expect(writeText.mock.calls.at(-1)?.[0]).toContain(
    "次に試すこと\n・12月7日(月)になったら、山田が同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く（まだ）\n・佐藤が紙の模型を作って、図書館の前で 3 人に見せる（途中）\n",
  );
});

const ROOM_B = "5f0c2d1e-3b4a-4c5d-8e9f-0a1b2c3d4e5f";

it("別のルームへ切り替えたら、前のルームの次の一歩をコピーの文に入れない", async () => {
  const roomA = completedRoomFixture();
  const roomB = completedRoomFixture({ roomId: ROOM_B });
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/follow-through"))
      return url.includes(ROOM_B)
        ? new Promise<Response>(() => {})
        : Promise.resolve(Response.json(followThroughResponseFixture()));
    return Promise.resolve(Response.json(url.includes(ROOM_B) ? roomB : roomA));
  });
  const { rerender } = render(<CompletedOutcome roomId={roomA.roomId} />);
  const copy = await screen.findByRole("button", { name: "成果をコピー" });
  await waitFor(async () => {
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls.at(-1)?.[0]).toContain("山田");
  });
  rerender(<CompletedOutcome roomId={roomB.roomId} />);
  fireEvent.click(await screen.findByRole("button", { name: "成果をコピー" }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls.at(-1)?.[0]).not.toContain("山田");
});

it("決めたアイデアだけの部屋（フリーボード）は、経緯を開くとアイデアの決定の場面を取りに行き、場面の帯を出さない", async () => {
  const room = completedRoomFixture({
    decisions: [{ phase: 3, noteId: "idea", content: "駅前で朝市を開く" }],
    idea: "駅前で朝市を開く",
    scenes: [
      { kind: "idea-decision", recordedAt: 1790683000000, status: "pending" },
    ],
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(room))
    .mockResolvedValueOnce(
      Response.json({ scene: room.scenes[0], board: null }),
    );
  vi.stubGlobal("fetch", withFollowThroughFetch(fetch));
  render(<CompletedOutcome roomId={room.roomId} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "検討の経緯を見る" }),
  );
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/scenes/idea-decision"),
      expect.anything(),
    ),
  );
  expect(
    await screen.findByRole("region", { name: "アイデアを決めたとき" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("navigation", { name: "見返す場面" }),
  ).not.toBeInTheDocument();
});
it("まとめマップの枝を開くと、決める場面の記録を 1 度だけ読み、ほかに出た問いを並べる", async () => {
  const room = completedRoomFixture();
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const kind = url.match(/\/scenes\/([a-z-]+)$/)?.[1];
    if (kind)
      return Response.json({
        scene: { kind, recordedAt: 1790683000000, status: "saved" },
        board: completedSceneBoardFixture(kind as CompletedSceneKind),
      });
    return Response.json(room);
  });
  vi.stubGlobal("fetch", withFollowThroughFetch(fetch));
  render(<CompletedOutcome roomId={room.roomId} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "ほかに出た問い" }),
  );
  const branch = await screen.findByRole("list", { name: "ほかに出た問い" });
  expect(branch).toHaveTextContent("声をかけるきっかけがない");
  expect(branch).not.toHaveTextContent(room.decisions[1].content);
  // 別の段を開いても、同じ記録を読み直さない。
  fireEvent.click(screen.getByRole("button", { name: /ほかに出た課題/ }));
  await screen.findByRole("list", { name: "ほかに出た課題" });
  const sceneCalls = fetch.mock.calls
    .map(([input]) => String(input))
    .filter((url) => url.includes("/scenes/"));
  expect(sceneCalls.toSorted()).toEqual([
    `/api/completed-rooms/${room.roomId}/scenes/idea-decision`,
    `/api/completed-rooms/${room.roomId}/scenes/problem-decision`,
    `/api/completed-rooms/${room.roomId}/scenes/question-decision`,
  ]);
});

it("読むだけの成果には、決めた 3 件・まとめマップ・持って帰る・検討の経緯の入口・盤面を開くだけを出し、ほかの道具は読まない", async () => {
  const room = completedRoomFixture();
  const fetch = vi.fn(withFollowThroughFetch(async () => Response.json(room)));
  vi.stubGlobal("fetch", fetch);
  render(
    <CompletedOutcome
      roomId={room.roomId}
      openBoard={<button type="button">盤面を開く</button>}
    />,
  );
  expect(
    await screen.findByRole("heading", { name: "決定した課題" }),
  ).toBeVisible();
  expect(screen.getByRole("heading", { name: "決定した問い" })).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "採用したアイデア" }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "成果をコピー" })).toBeVisible();
  expect(screen.getByRole("button", { name: "盤面を開く" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "検討の経緯を見る" }),
  ).toBeVisible();
  // 盤面で使う道具と、人に知らせなくてよい見出し・説明は出さない。
  expect(screen.queryByText("次の一歩と検証の道具")).toBeNull();
  expect(screen.queryByRole("heading", { name: "次に試すこと" })).toBeNull();
  expect(screen.queryByRole("navigation", { name: "成果の進め方" })).toBeNull();
  expect(screen.queryByRole("region", { name: "記録情報" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Googleとの連携" })).toBeNull();
  expect(screen.queryByRole("button", { name: "フィードバック" })).toBeNull();
  const read = fetch.mock.calls.map(([input]) => String(input));
  expect(read.some((url) => /\/(reflection|graph|prd)$/.test(url))).toBe(false);
  expect(fetch.mock.calls.some(([, init]) => init?.method === "POST")).toBe(
    false,
  );
});

it("検討の経緯は全面に重ねて開き、閉じると読むだけの成果へ戻って、開いたボタンにフォーカスを戻す", async () => {
  const room = completedRoomFixture();
  vi.stubGlobal(
    "fetch",
    withFollowThroughFetch(async (input: RequestInfo | URL) => {
      const kind = String(input).match(/\/scenes\/([a-z-]+)$/)?.[1];
      if (kind)
        return Response.json({
          scene: { kind, recordedAt: 1790683000000, status: "saved" },
          board: completedSceneBoardFixture(kind as CompletedSceneKind),
        });
      return Response.json(room);
    }),
  );
  render(<CompletedOutcome roomId={room.roomId} />);
  const opener = await screen.findByRole("button", {
    name: "検討の経緯を見る",
  });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole("dialog", {
    name: "検討の経緯を見る",
  });
  expect(
    await within(dialog).findByRole("navigation", { name: "見返す場面" }),
  ).toBeVisible();
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "検討の経緯を見る" }),
    ).toBeNull(),
  );
  expect(screen.getByRole("button", { name: "成果をコピー" })).toBeVisible();
  await waitFor(() => expect(opener).toHaveFocus());
});
