import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMPLETED_ROOM_DELETED_REASON } from "@/contracts/completed-rooms";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  enabled: vi.fn(),
  enough: vi.fn(),
  user: vi.fn(),
  redirect: vi.fn(),
  prepare: vi.fn(),
}));
vi.mock("@/features/verification", () => ({
  isVerificationEnabled: mocks.enabled,
  VerificationFollower: () => <span data-testid="follower" />,
}));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.api }));
vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: mocks.user,
}));
vi.mock("@/features/auth", async (importOriginal) => ({
  getLoginPath: (await importOriginal<typeof import("@/features/auth")>())
    .getLoginPath,
  signOut: vi.fn(),
  startGoogleAccountLink: vi.fn(),
}));
vi.mock("@/lib/session/room-entry", () => ({
  hasRoomEntryTime: mocks.enough,
  freshEntrySeconds: () => 600,
  issueRoomEntry: vi.fn().mockResolvedValue("admission"),
}));
vi.mock("@/features/room-lifecycle", async () => ({
  OpeningBoardView: () => null,
  RoomUnconfirmedView: ({ retryHref }: { retryHref: string }) => (
    <span data-testid="room-unconfirmed" data-retry-href={retryHref} />
  ),
  ...(await import("@/features/room-lifecycle/logic/room-page-access")),
  RoomAdmissionGate: ({
    sessionKind,
    allowFreshEntry,
    entryToken,
    children,
  }: {
    sessionKind?: string;
    allowFreshEntry?: boolean;
    entryToken?: string;
    children?: import("react").ReactNode;
  }) => (
    <span data-testid="admission-gate" data-session-kind={sessionKind}>
      入室前の認証確認
      {allowFreshEntry && !entryToken && children}
    </span>
  ),
  GuestIdentityUnavailable: ({ loginHref }: { loginHref?: string }) => (
    <span data-testid="identity-unavailable" data-login-href={loginHref} />
  ),
  ParticipationSwitch: ({
    pendingOperation,
    failedOperation,
  }: {
    pendingOperation?: { operationId: string };
    failedOperation?: { failure?: { operationId: string } };
  }) => (
    <span>
      既存参加先を整理
      <span data-testid="recovery-operation">
        {pendingOperation?.operationId ?? failedOperation?.failure?.operationId}
      </span>
    </span>
  ),
}));
vi.mock("@/features/room", () => ({
  RoomEntryPreview: () => <span>ルームの背景</span>,
  RoomSocketScript: ({ roomId }: { roomId: string }) => (
    <span data-testid="early-socket">{roomId}</span>
  ),
  RoomBoard: () => <span>通常のボード</span>,
  RoomLobby: ({
    freshEntryForMs,
    freshEntryUntil,
  }: {
    freshEntryForMs?: number;
    freshEntryUntil?: number;
  }) => (
    <span
      data-testid="lobby"
      data-fresh-entry-for-ms={freshEntryForMs}
      data-fresh-entry-until={freshEntryUntil}
    >
      通常のロビー
    </span>
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  redirect: mocks.redirect,
}));

import RoomPage from "./page";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
vi.mock("@/lib/session/room-entry-session", () => ({
  prepareRoomEntrySession: mocks.prepare,
}));
vi.mock("@/lib/session/request-base-url", () => ({
  getRequestBaseUrl: async () => "https://example.test",
}));
beforeEach(() => {
  mocks.user.mockResolvedValue({ sub: "11111111-1111-4111-8111-111111111111" });
  mocks.prepare.mockClear();
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.api.mockClear();
  mocks.enough.mockReturnValue(true);
  mocks.enabled.mockReturnValue(true);
  mocks.api.mockImplementation(async (path: string) =>
    path.startsWith("/api/completed-rooms/")
      ? Response.json({ error: "not found" }, { status: 404 })
      : Response.json(
          path.endsWith("/members")
            ? { members: [] }
            : {
                roomId: id,
                inviteCode: "ABCDEF",

                phase: { kind: "step", phase: 3, step: 1 },
              },
        ),
  );
});
it("通常URLには検証機能を載せず、追従URLだけに載せる", async () => {
  const { unmount } = render(
    await RoomPage({ params: Promise.resolve({ id }) }),
  );
  expect(screen.queryByTestId("follower")).not.toBeInTheDocument();
  unmount();
  render(
    await RoomPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ verify: "follow" }),
    }),
  );
  expect(screen.getByTestId("follower")).toBeInTheDocument();
});
it("通常起動では追従URLを指定しても検証機能を載せない", async () => {
  mocks.enabled.mockReturnValue(false);
  render(
    await RoomPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ verify: "follow" }),
    }),
  );
  expect(screen.queryByTestId("follower")).not.toBeInTheDocument();
});
it("退出済みの完了時閲覧者は現在の在籍判定より先に再訪へ進む", async () => {
  mocks.api.mockImplementation(async (path: string) =>
    path.startsWith("/api/completed-rooms/")
      ? Response.json({ roomId: id })
      : Response.json({ error: "not found" }, { status: 404 }),
  );
  await expect(RoomPage({ params: Promise.resolve({ id }) })).rejects.toThrow(
    "redirect",
  );
  expect(mocks.redirect).toHaveBeenCalledWith(`/completed-rooms/${id}`);
});
it("完了の確認が終わるまでは、先に届いたルームの結果で画面を決めない", async () => {
  const answer = mocks.api.getMockImplementation();
  let releaseCompleted = () => {};
  const completedGate = new Promise<void>((resolve) => {
    releaseCompleted = resolve;
  });
  mocks.api.mockImplementation(async (path: string) => {
    if (path.startsWith("/api/completed-rooms/")) await completedGate;
    return answer?.(path);
  });
  let settled = false;
  const page = RoomPage({ params: Promise.resolve({ id }) }).finally(() => {
    settled = true;
  });
  await vi.waitFor(() => {
    expect(mocks.api).toHaveBeenCalledWith(`/api/rooms/${id}/members`);
    expect(mocks.api).toHaveBeenCalledWith(`/api/rooms/${id}`);
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(settled).toBe(false);
  releaseCompleted();
  render(await page);
  expect(screen.getByText("通常のボード")).toBeInTheDocument();
});
it("ルームの問い合わせが失敗しても、完了していれば再訪へ進む", async () => {
  mocks.api.mockImplementation(async (path: string) => {
    if (path.startsWith("/api/completed-rooms/"))
      return Response.json({ roomId: id });
    throw new Error("connection lost");
  });
  await expect(RoomPage({ params: Promise.resolve({ id }) })).rejects.toThrow(
    "redirect",
  );
  expect(mocks.redirect).toHaveBeenCalledWith(`/completed-rooms/${id}`);
});
const unavailable = () =>
  Response.json({ error: "unavailable" }, { status: 503 });
const lost = async (): Promise<Response> => {
  throw new DOMException("timeout", "TimeoutError");
};
const rejected = (reason: string) =>
  Response.json({ kind: "rejected", reason, error: "断り" }, { status: 409 });
// 中身の形が崩れた応答も、確かめられなかった扱いにする。
const broken = () => new Response("<html>", { status: 200 });

it.each([
  { failure: "時間切れ", respond: lost },
  { failure: "503", respond: unavailable },
  { failure: "500", respond: () => new Response(null, { status: 500 }) },
  {
    failure: "削除の知らせでない410",
    respond: () => Response.json({ error: "gone" }, { status: 410 }),
  },
])(
  "完了を確かめられなければ（$failure）、成果へ送らず同じ URL を読み直せる画面にする",
  async ({ respond }) => {
    const answer = mocks.api.getMockImplementation();
    mocks.api.mockImplementation(async (path: string) =>
      path.startsWith("/api/completed-rooms/") ? respond() : answer?.(path),
    );
    const { unmount } = render(
      await RoomPage({ params: Promise.resolve({ id }) }),
    );
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(screen.getByTestId("room-unconfirmed")).toHaveAttribute(
      "data-retry-href",
      `/rooms/${id}`,
    );
    // 完了したかが分からない間は、盤面も招待情報も接続も出さない。
    expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
    expect(screen.queryByTestId("early-socket")).not.toBeInTheDocument();
    unmount();
    // 確認が戻ったら、同じ URL で盤面に入れる。
    mocks.api.mockImplementation(async (path: string) => answer?.(path));
    render(await RoomPage({ params: Promise.resolve({ id }) }));
    expect(screen.getByText("通常のボード")).toBeInTheDocument();
  },
);

it("確かめられないときの読み直し先は、入室の控えを残す", async () => {
  mocks.api.mockImplementation(async () => unavailable());
  render(
    await RoomPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ entry: "ticket" }),
    }),
  );
  expect(screen.getByTestId("room-unconfirmed")).toHaveAttribute(
    "data-retry-href",
    `/rooms/${id}?entry=ticket`,
  );
});

it("管理者が消した成果の410は、消した日時を出す成果の画面へ進む", async () => {
  mocks.api.mockImplementation(async (path: string) =>
    path.startsWith("/api/completed-rooms/")
      ? Response.json(
          {
            error: "削除",
            reason: COMPLETED_ROOM_DELETED_REASON,
            deletedAt: 1,
          },
          { status: 410 },
        )
      : Response.json({ error: "not found" }, { status: 404 }),
  );
  await expect(RoomPage({ params: Promise.resolve({ id }) })).rejects.toThrow(
    "redirect",
  );
  expect(mocks.redirect).toHaveBeenCalledWith(`/completed-rooms/${id}`);
});

it.each([401, 403])(
  "完了の確認が%iで断られたら、ルームの結果を使わず本人確認の案内がある成果の画面へ進む",
  async (status) => {
    const answer = mocks.api.getMockImplementation();
    mocks.api.mockImplementation(async (path: string) =>
      path.startsWith("/api/completed-rooms/")
        ? Response.json({ error: "denied" }, { status })
        : answer?.(path),
    );
    await expect(RoomPage({ params: Promise.resolve({ id }) })).rejects.toThrow(
      "redirect",
    );
    expect(mocks.redirect).toHaveBeenCalledWith(`/completed-rooms/${id}`);
  },
);

describe.each(["board", "start"])("%sのルームの問い合わせ", (kind) => {
  const open = async () => {
    const Page =
      kind === "board" ? RoomPage : (await import("./start/page")).default;
    return Page({ params: Promise.resolve({ id }) });
  };
  const answerRoom = (respond: () => Response | Promise<Response>) =>
    mocks.api.mockImplementation(async (path: string) =>
      path.startsWith("/api/completed-rooms/")
        ? Response.json({}, { status: 404 })
        : path.endsWith("/members")
          ? Response.json({ members: [] })
          : respond(),
    );
  it.each([
    { failure: "時間切れ", respond: lost },
    { failure: "503", respond: unavailable },
    { failure: "500", respond: () => new Response(null, { status: 500 }) },
    { failure: "読めない本文", respond: broken },
    // 在籍は確かめたが、参加先の記録を今は読めないとき（workers/account/）。
    ...["participation_unavailable", "destination_unavailable", "busy"].map(
      (reason) => ({ failure: reason, respond: () => rejected(reason) }),
    ),
  ])(
    "確かめられなければ（$failure）、無いルームと案内せず読み直せる画面にする",
    async ({ respond }) => {
      answerRoom(respond);
      render(await open());
      expect(screen.getByTestId("room-unconfirmed")).toHaveAttribute(
        "data-retry-href",
        `/rooms/${id}${kind === "start" ? "/start" : ""}`,
      );
      expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
      expect(screen.queryByTestId("lobby")).not.toBeInTheDocument();
    },
  );
  it("移動先が終わっていると断られたら、今までどおり開けない画面にする", async () => {
    answerRoom(() => rejected("destination_closed"));
    await expect(open()).rejects.toThrow("404");
  });
  it.each([401, 403, 404])(
    "%iなら、今までどおり開けない画面にする",
    async (status) => {
      answerRoom(() => Response.json({ error: "denied" }, { status }));
      await expect(open()).rejects.toThrow("404");
    },
  );
});

it("控えなしで入れるときだけ、HTML から接続を先に張る", async () => {
  const open = async (entry?: string) =>
    render(
      await RoomPage({
        params: Promise.resolve({ id }),
        searchParams: Promise.resolve({ entry }),
      }),
    );
  const fresh = await open();
  expect(screen.getByTestId("early-socket")).toHaveTextContent(id);
  fresh.unmount();
  const ticket = await open("ticket");
  expect(screen.queryByTestId("early-socket")).not.toBeInTheDocument();
  ticket.unmount();
  mocks.enough.mockReturnValue(false);
  await open();
  expect(screen.queryByTestId("early-socket")).not.toBeInTheDocument();
});

it("startでも、控えなしで入れるときだけ接続を先に張る", async () => {
  mocks.api.mockImplementation(async (path: string) =>
    Response.json(
      path.endsWith("/members")
        ? { members: [] }
        : { roomId: id, inviteCode: "ABCDEF", phase: { kind: "lobby" } },
    ),
  );
  const Page = (await import("./start/page")).default;
  const open = async () =>
    render(await Page({ params: Promise.resolve({ id }) }));
  const fresh = await open();
  expect(screen.getByTestId("early-socket")).toHaveTextContent(id);
  fresh.unmount();
  mocks.enough.mockReturnValue(false);
  await open();
  expect(screen.queryByTestId("early-socket")).not.toBeInTheDocument();
});

it("残り時間が不足した新しい直リンクは共有画面をマウントしない", async () => {
  mocks.enough.mockReturnValue(false);
  render(await RoomPage({ params: Promise.resolve({ id }) }));
  expect(screen.getByText("入室前の認証確認")).toBeInTheDocument();
  expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
});
it("URLのentry指定だけで同じ入室として扱わずタブと一回消費を確認する", async () => {
  render(
    await RoomPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ entry: "untrusted", tab: "untrusted" }),
    }),
  );
  expect(screen.getByText("入室前の認証確認")).toBeInTheDocument();
  expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
});

it("旧複数参加の直リンクは整理確認を表示しボードを描画しない", async () => {
  const { switchConfirmation } = await import(
    "@/features/room-lifecycle/logic/participation.fixture"
  );
  mocks.api.mockImplementation(async (path: string) =>
    path.startsWith("/api/completed-rooms/")
      ? Response.json({}, { status: 404 })
      : Response.json({ confirmation: switchConfirmation() }, { status: 409 }),
  );
  render(await RoomPage({ params: Promise.resolve({ id }) }));
  expect(screen.getByText("既存参加先を整理")).toBeInTheDocument();
  expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
});

it.each(["board", "start"])(
  "%sの直接再訪で503 pendingを404にせず回復画面へ渡す",
  async (kind) => {
    const Page =
      kind === "board" ? RoomPage : (await import("./start/page")).default;
    mocks.api.mockImplementation(async (path: string) =>
      path.startsWith("/api/completed-rooms/")
        ? Response.json({}, { status: 404 })
        : Response.json(
            {
              kind: "pending",
              operationId: "22222222-2222-4222-8222-222222222222",
              progress: "joining",
              error: "結果を確認してください",
            },
            { status: 503 },
          ),
    );
    render(await Page({ params: Promise.resolve({ id }) }));
    expect(screen.getByText("既存参加先を整理")).toBeInTheDocument();
    expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
  },
);

it("startは盤面へ控えなしで入れる残り時間をロビーへ渡す", async () => {
  mocks.api.mockImplementation(async (path: string) =>
    Response.json(
      path.endsWith("/members")
        ? { members: [] }
        : { roomId: id, inviteCode: "ABCDEF", phase: { kind: "lobby" } },
    ),
  );
  const Page = (await import("./start/page")).default;
  const before = Date.now();
  render(await Page({ params: Promise.resolve({ id }) }));
  const lobby = screen.getByTestId("lobby");
  expect(lobby).toHaveAttribute("data-fresh-entry-for-ms", "600000");
  const until = Number(lobby.getAttribute("data-fresh-entry-until"));
  expect(until).toBeGreaterThanOrEqual(before + 600000);
  expect(until).toBeLessThanOrEqual(Date.now() + 600000);
});

it("startでも、メンバーの問い合わせはルームの問い合わせを待たずに始める", async () => {
  let releaseRoom = () => {};
  const roomGate = new Promise<void>((resolve) => {
    releaseRoom = resolve;
  });
  mocks.api.mockImplementation(async (path: string) => {
    if (path === `/api/rooms/${id}`) await roomGate;
    return Response.json(
      path.endsWith("/members")
        ? { members: [] }
        : { roomId: id, inviteCode: "ABCDEF", phase: { kind: "lobby" } },
    );
  });
  const Page = (await import("./start/page")).default;
  const page = Page({ params: Promise.resolve({ id }) });
  await vi.waitFor(() =>
    expect(mocks.api).toHaveBeenCalledWith(`/api/rooms/${id}/members`),
  );
  releaseRoom();
  render(await page);
  expect(screen.getByTestId("lobby")).toBeInTheDocument();
});

it.each(["board", "start"])(
  "%sの確定失敗は終了した操作のIDを結果画面へ渡す",
  async (kind) => {
    const { failedParticipation } = await import(
      "@/features/room-lifecycle/logic/participation.fixture"
    );
    const Page =
      kind === "board" ? RoomPage : (await import("./start/page")).default;
    mocks.api.mockImplementation(async (path: string) =>
      path.startsWith("/api/completed-rooms/")
        ? Response.json({}, { status: 404 })
        : Response.json(failedParticipation(), { status: 409 }),
    );
    render(await Page({ params: Promise.resolve({ id }) }));
    expect(screen.getByTestId("recovery-operation")).toHaveTextContent(
      failedParticipation().failure.operationId,
    );
    expect(screen.queryByText("通常のボード")).not.toBeInTheDocument();
  },
);

it.each([
  { kind: "board", query: false },
  { kind: "start", query: false },
  { kind: "board", query: true },
  { kind: "start", query: true },
])(
  "$kindで本人がなくクエリ指定$queryなら復帰先付きのログイン先を本人確認不可画面へ渡す",
  async ({ kind, query }) => {
    mocks.user.mockResolvedValue(null);
    const Page =
      kind === "board" ? RoomPage : (await import("./start/page")).default;
    render(
      await Page({
        params: Promise.resolve({ id }),
        searchParams: query
          ? Promise.resolve({ verify: "follow", entry: "token", tab: "tab-id" })
          : undefined,
      }),
    );
    expect(mocks.redirect).not.toHaveBeenCalled();
    const path = `/rooms/${id}${kind === "start" ? "/start" : ""}${query ? "?verify=follow&entry=token" : ""}`;
    expect(screen.getByTestId("identity-unavailable")).toHaveAttribute(
      "data-login-href",
      `/login?next=${encodeURIComponent(path)}&guest_next=%2Fhome`,
    );
    expect(mocks.api).not.toHaveBeenCalled();
    expect(mocks.prepare).not.toHaveBeenCalled();
  },
);
it.each(["board", "start"])(
  "%sでゲストの時間が不足したら種別をgateへ渡し描画中にCookieを更新しない",
  async (kind) => {
    mocks.user.mockResolvedValue({
      kind: "guest",
      sub: "11111111-1111-4111-8111-111111111111",
      email: null,
      exp: 1800000000,
    });
    mocks.enough.mockReturnValue(false);
    if (kind === "start")
      mocks.api.mockImplementation(async (path: string) =>
        Response.json(
          path.endsWith("/members")
            ? { members: [] }
            : {
                roomId: id,
                inviteCode: "ABCDEF",

                phase: { kind: "lobby" },
              },
        ),
      );
    const Page =
      kind === "board" ? RoomPage : (await import("./start/page")).default;
    render(await Page({ params: Promise.resolve({ id }) }));
    expect(screen.getByTestId("admission-gate")).toHaveAttribute(
      "data-session-kind",
      "guest",
    );
    expect(mocks.prepare).not.toHaveBeenCalled();
  },
);
