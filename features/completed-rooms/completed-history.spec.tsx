import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type {
  CompletedBoardResponse,
  CompletedScene,
  CompletedSceneKind,
} from "@/contracts/completed-rooms";
import {
  completedRoomDeletedFixture,
  completedRoomFixture,
  completedSceneBoardFixture,
} from "@/contracts/completed-rooms.fixture";
import appJa from "@/messages/ja/app.json";
import { CompletedHistory } from "./completed-history";

vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  const translators = new Map<string, unknown>();
  return {
    ...actual,
    useLocale: () => "ja",
    useTranslations: (namespace?: string) => {
      const key = namespace ?? "";
      const cached = translators.get(key);
      if (cached) return cached;
      const translator = actual.createTranslator({
        locale: "ja",
        messages: { app: appJa },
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const room = completedRoomFixture();
function saved(kind: CompletedSceneKind): CompletedBoardResponse {
  return {
    scene: { kind, recordedAt: 1790683000000, status: "saved" },
    board: completedSceneBoardFixture(kind),
  };
}
function sceneKindOf(input: RequestInfo | URL): CompletedSceneKind {
  const kind = String(input).match(/\/scenes\/([a-z-]+)$/)?.[1];
  if (!kind) throw new Error(`場面の URL ではない: ${String(input)}`);
  return kind as CompletedSceneKind;
}
function renderHistory(
  scenes: CompletedScene[] = room.scenes,
  onUnavailable = vi.fn(),
) {
  render(
    <CompletedHistory
      roomId={room.roomId}
      scenes={scenes}
      onUnavailable={onUnavailable}
    />,
  );
  return onUnavailable;
}
const strip = () => screen.getByRole("navigation", { name: "見返す場面" });

it("開くと最初の場面を先に読み、帯の絵のために残りの場面を 1 つずつ読む", async () => {
  let inFlight = 0;
  let most = 0;
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    inFlight += 1;
    most = Math.max(most, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 0));
    inFlight -= 1;
    return Response.json(saved(sceneKindOf(input)));
  });
  vi.stubGlobal("fetch", fetch);
  renderHistory();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(5));
  expect(fetch.mock.calls.map(([input]) => sceneKindOf(input))).toEqual([
    "problem-grouping",
    "problem-decision",
    "question-decision",
    "idea-mapping",
    "idea-decision",
  ]);
  expect(most).toBe(1);
  // 読み終えた場面へ移っても、読み直さない。
  fireEvent.click(
    within(strip()).getByRole("button", { name: /アイデアを決めたとき/ }),
  );
  await screen.findByRole("region", { name: "アイデアを決めたとき" });
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("開発時の StrictMode で effect が付け直されても、読みかけの場面を読み直して盤面を出す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (init?.signal?.aborted) throw new DOMException("", "AbortError");
      return Response.json(saved(sceneKindOf(input)));
    }),
  );
  render(
    <StrictMode>
      <CompletedHistory
        roomId={room.roomId}
        scenes={room.scenes}
        onUnavailable={vi.fn()}
      />
    </StrictMode>,
  );
  const first = await screen.findByRole("region", {
    name: "課題をグループ化したとき",
  });
  expect(
    await within(first).findByRole("button", {
      name: /声をかけるきっかけがない/,
    }),
  ).toBeInTheDocument();
});

it("帯の場面を押すと、その場面の付箋を盤面に出し、帯と名前の札でいまの場面を示す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      Response.json(saved(sceneKindOf(input))),
    ),
  );
  renderHistory();
  const first = await screen.findByRole("region", {
    name: "課題をグループ化したとき",
  });
  expect(
    await within(first).findByRole("button", {
      name: /声をかけるきっかけがない/,
    }),
  ).toBeInTheDocument();
  expect(first).toHaveTextContent("1 / 5");
  fireEvent.click(
    within(strip()).getByRole("button", { name: /問いを決めたとき/ }),
  );
  const question = await screen.findByRole("region", {
    name: "問いを決めたとき",
  });
  expect(question).toHaveTextContent("3 / 5");
  expect(
    await within(question).findByRole("button", {
      name: /どうすれば気軽に学び合う仲間と出会えるだろう？.*採用済み/,
    }),
  ).toBeInTheDocument();
  expect(
    within(strip()).getByRole("button", { name: /問いを決めたとき/ }),
  ).toHaveAttribute("aria-current", "true");
  expect(
    within(strip()).getByRole("button", { name: /課題をグループ化したとき/ }),
  ).not.toHaveAttribute("aria-current");
});

it("← → キーで隣の場面へ移り、端では止まる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      Response.json(saved(sceneKindOf(input))),
    ),
  );
  renderHistory();
  const first = await screen.findByRole("region", {
    name: "課題をグループ化したとき",
  });
  fireEvent.keyDown(first, { key: "ArrowLeft" });
  expect(
    screen.getByRole("region", { name: "課題をグループ化したとき" }),
  ).toBeInTheDocument();
  fireEvent.keyDown(first, { key: "ArrowRight" });
  const second = await screen.findByRole("region", {
    name: "課題を決めたとき",
  });
  expect(second).toHaveFocus();
  const thumb = within(strip()).getByRole("button", {
    name: /課題を決めたとき/,
  });
  thumb.focus();
  fireEvent.keyDown(thumb, { key: "ArrowRight" });
  // 帯から動かしたときは、帯のいまの場面へ入力の位置を移す。
  await waitFor(() =>
    expect(
      within(strip()).getByRole("button", { name: /問いを決めたとき/ }),
    ).toHaveFocus(),
  );
});

it("まだ表示できない場面は盤面の中の再取得で読み直し、読めたら付箋を出す", async () => {
  let pending = true;
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const kind = sceneKindOf(input);
    if (kind === "problem-grouping" && pending)
      return Response.json({
        scene: { kind, recordedAt: 1790683000000, status: "pending" },
        board: null,
      });
    return Response.json(saved(kind));
  });
  vi.stubGlobal("fetch", fetch);
  renderHistory();
  const board = await screen.findByRole("region", {
    name: "課題をグループ化したとき",
  });
  await within(board).findByText(
    "この場面はまだ表示できません。時間をおいて再取得してください。",
  );
  pending = false;
  fireEvent.click(within(board).getByRole("button", { name: "再取得" }));
  expect(
    await within(board).findByRole("button", {
      name: /声をかけるきっかけがない/,
    }),
  ).toBeInTheDocument();
  expect(
    within(board).queryByRole("button", { name: "再取得" }),
  ).not.toBeInTheDocument();
});

it("通信に失敗した場面は盤面の中に失敗と再取得を出し、ほかの場面は読める", async () => {
  let fail = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const kind = sceneKindOf(input);
      if (kind === "problem-grouping" && fail)
        throw new TypeError("Failed to fetch");
      return Response.json(saved(kind));
    }),
  );
  renderHistory();
  const board = await screen.findByRole("region", {
    name: "課題をグループ化したとき",
  });
  expect(await within(board).findByRole("alert")).toHaveTextContent(
    "場面を取得できませんでした。",
  );
  expect(within(board).getByRole("alert")).not.toHaveTextContent(
    /Failed to fetch/,
  );
  fail = false;
  const retry = within(board).getByRole("button", { name: "再取得" });
  retry.focus();
  fireEvent.click(retry);
  // 押したボタンが消えても、フォーカスは盤面に残り、← → で場面を移れる。
  expect(board).toHaveFocus();
  expect(
    await within(board).findByRole("button", {
      name: /声をかけるきっかけがない/,
    }),
  ).toBeInTheDocument();
});

it("記録のない場面は読みに行かず、再取得を出さずに記録がないことを出す", async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) =>
    Response.json(saved(sceneKindOf(input))),
  );
  vi.stubGlobal("fetch", fetch);
  renderHistory(
    room.scenes.map((scene, index) =>
      index === 0
        ? { ...scene, recordedAt: null, status: "before-recording" }
        : scene,
    ),
  );
  // 開いたときは記録のある場面を出すので、帯から記録のない場面へ移る。
  await screen.findByRole("region", { name: "課題を決めたとき" });
  fireEvent.click(
    within(strip()).getByRole("button", { name: /課題をグループ化したとき/ }),
  );
  const board = await screen.findByRole("region", {
    name: "課題をグループ化したとき",
  });
  expect(board).toHaveTextContent("記録機能の導入前のルームです。");
  expect(
    within(board).queryByRole("button", { name: "再取得" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
  expect(fetch.mock.calls.map(([input]) => sceneKindOf(input))).not.toContain(
    "problem-grouping",
  );
});

it("場面が 1 つの部屋（フリーボード）は帯を出さず、盤面に場面の名前だけを出す", async () => {
  const scenes: CompletedScene[] = [
    { kind: "idea-decision", recordedAt: 1790683000000, status: "saved" },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      Response.json(saved(sceneKindOf(input))),
    ),
  );
  renderHistory(scenes);
  const board = await screen.findByRole("region", {
    name: "アイデアを決めたとき",
  });
  expect(board).toHaveTextContent("アイデアを決めたとき");
  expect(board).not.toHaveTextContent("1 / 1");
  expect(
    screen.queryByRole("navigation", { name: "見返す場面" }),
  ).not.toBeInTheDocument();
});

it("場面を読んだときに管理者が消していたら、消した日時を知らせる", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json(completedRoomDeletedFixture(), { status: 410 }),
      ),
  );
  const onUnavailable = renderHistory();
  await waitFor(() =>
    expect(onUnavailable).toHaveBeenCalledWith({
      deletedAt: completedRoomDeletedFixture().deletedAt,
    }),
  );
});

it.each([401, 404] as const)(
  "場面を読んだときに %d なら、その状態を知らせる",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status })),
    );
    const onUnavailable = renderHistory();
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledWith({ status }));
  },
);

it("開いたときは、記録のある最初の場面を出す（記録の無い場面から始めない）", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      Response.json(saved(sceneKindOf(input))),
    ),
  );
  renderHistory([
    { kind: "problem-decision", recordedAt: null, status: "missing" },
    { kind: "question-decision", recordedAt: 1790683000000, status: "saved" },
    { kind: "idea-decision", recordedAt: 1790683000000, status: "saved" },
  ]);
  expect(
    await screen.findByRole("region", { name: "問いを決めたとき" }),
  ).toBeInTheDocument();
});
