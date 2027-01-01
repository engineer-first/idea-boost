import { loadDisplayName } from "@/features/auth";

vi.mock("@/features/auth/logic/display-name-actions", () => ({
  loadDisplayName: vi.fn(async () => ({ ok: true, name: "保存済み" })),
  saveDisplayName: vi.fn(),
}));

import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { issueCreationId } from "@/contracts/room-creation";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import {
  saveHomeThemeDraft,
  takeHomeThemeDraftOrigin,
} from "@/lib/room-client/home-theme-draft";
import { takePendingRoomRecipe } from "@/lib/room-client/pending-room-recipe";
import type { RoomCreationIntent } from "../logic/room-creation-storage";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  create: vi.fn(),
  issue: vi.fn(),
  query: vi.fn(),
  returnTo: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  submitted: vi.fn(),
  receipt: vi.fn(),
  selected: vi.fn(),
  update: vi.fn(),
  list: vi.fn(),
  clear: vi.fn(),
  opened: vi.fn(),
  refresh: () => {},
  participationQuery: vi.fn(),
  capture: vi.fn(),
}));
vi.mock("@/features/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth")>()),
  startRoomReauthentication: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push }),
}));
vi.mock("../logic/participation-actions", () => ({
  queryParticipation: m.participationQuery,
}));
vi.mock("../logic/actions", () => ({
  createRoom: m.create,
  issueRoomCreation: m.issue,
  queryRoomCreation: m.query,
  returnToRoom: m.returnTo,
}));
vi.mock("../logic/room-creation-storage", () => ({
  wasRoomCreationOpened: m.opened,
  readRoomCreationIntent: m.read,
  saveRoomCreationIntent: m.save,
  markRoomCreationSubmitted: m.submitted,
  saveRoomCreationResult: m.receipt,
  isRoomCreationSelected: m.selected,
  updateRoomCreationIntent: m.update,
  listRoomCreationIntents: m.list,
  clearRoomCreationIntent: m.clear,
  subscribeRoomCreations: (onChange: () => void) => {
    m.refresh = onChange;
    return () => {};
  },
  notifyRoomCreations: vi.fn(),
}));
const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: m.capture,
}));
const sockets = vi.hoisted(() => ({
  open: vi.fn(),
  rename: vi.fn(),
  discard: vi.fn(),
}));
vi.mock("@/lib/room-client/room-client", () => ({
  openRoomSocketEarly: sockets.open,
  renameEarlyRoomSocket: sockets.rename,
  discardEarlyRoomSockets: sockets.discard,
}));
vi.mock("../logic/lifecycle-notify", () => ({
  lifecycleNotify: { rememberDeparture: vi.fn() },
}));

import { useRoomCreation } from "../logic/use-room-creation";
import { CreateRoomSection } from "./create-room-section";

const USER = "11111111-1111-4111-8111-111111111111",
  OTHER = "22222222-2222-4222-8222-222222222222",
  ROOM = "33333333-3333-4333-8333-333333333333";
function intent(): RoomCreationIntent {
  return {
    ...issueCreationId(),
    expectedPrincipal: USER,
    name: "saved",
    generation: "generation",
    state: "submitted",
  };
}
async function click(label = "新しいルームを作成") {
  const button = await screen.findByRole("button", { name: label });
  await waitFor(() => expect(button).not.toBeDisabled());
  await userEvent.click(button);
}
beforeEach(() => {
  vi.resetAllMocks();
  m.read.mockResolvedValue(null);
  m.opened.mockReturnValue(false);
  m.list.mockResolvedValue([]);
  m.issue.mockResolvedValue({ ok: true, issued: issueCreationId() });
  m.query.mockResolvedValue({
    ok: true,
    status: { kind: "unknown", acceptance: "open" },
  });
  m.save.mockImplementation(async (_u, v) => v);
  m.submitted.mockImplementation(async (_u, v) => ({
    ...v,
    state: "submitted",
  }));
  m.receipt.mockImplementation(async (_u, v, roomId) => ({
    ...v,
    state: "known",
    roomId,
    name: "",
    unopened: true,
  }));
  m.update.mockImplementation(async (_u, v, c) => ({ ...v, ...c }));
  m.selected.mockResolvedValue(true);
  m.create.mockResolvedValue({ ok: true, roomId: ROOM });
  m.returnTo.mockResolvedValue({ kind: "ready", href: `/rooms/${ROOM}/start` });
});
describe("ホームからのルーム作成", () => {
  it("確認なしで入力した名前のルームを作成し、作れたことはロビーへ移ることで伝える（通知は出さない）", async () => {
    render(<CreateRoomSection currentUserId={USER} />);
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    await userEvent.type(screen.getByRole("textbox"), "相談");
    await click();
    await waitFor(() =>
      expect(m.push).toHaveBeenCalledWith(`/rooms/${ROOM}/start`),
    );
    expect(m.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "相談" }),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
  it("作成の返事を待たずに接続を張り始め、できたルームの接続として引き継ぐ", async () => {
    const issued = issueCreationId();
    m.issue.mockResolvedValue({ ok: true, issued });
    let finish = (_result: unknown) => {};
    m.create.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    const creating = expect.stringContaining(
      `/api/room-creations/${issued.requestId}/ws`,
    );
    await waitFor(() => expect(sockets.open).toHaveBeenCalledWith(creating));
    expect(m.create).toHaveBeenCalled();
    expect(sockets.rename).not.toHaveBeenCalled();
    await act(async () => finish({ ok: true, roomId: ROOM }));
    await waitFor(() => expect(m.push).toHaveBeenCalled());
    expect(sockets.rename).toHaveBeenCalledWith(
      creating,
      expect.stringContaining(`/api/rooms/${ROOM}/ws`),
    );
    expect(sockets.discard).not.toHaveBeenCalled();
  });
  it.each([
    [
      "セッションを延ばして終わった",
      () => Promise.resolve({ ok: true, roomId: ROOM, entryToken: "token" }),
    ],
    ["断られた", () => Promise.resolve({ ok: false, outcome: "unknown" })],
    ["通信が切れた", () => Promise.reject(new Error("connection lost"))],
  ])("作成が%sら、並べて張った接続を捨てる", async (_label, result) => {
    m.create.mockImplementation(result);
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() =>
      expect(sockets.discard).toHaveBeenCalledWith(
        expect.stringContaining("/api/room-creations/"),
      ),
    );
    expect(sockets.rename).not.toHaveBeenCalled();
  });
  it("作ったばかりのルームへは、戻り先を問い合わせ直さずに移る", async () => {
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() =>
      expect(m.push).toHaveBeenCalledWith(`/rooms/${ROOM}/start`),
    );
    expect(m.returnTo).not.toHaveBeenCalled();
  });
  it("選んだ流れの見本を、作った部屋の開始待ちへ控える", async () => {
    sessionStorage.clear();
    render(
      <CreateRoomSection
        currentUserId={USER}
        recipePicker={
          <input
            type="radio"
            name="recipe"
            value="quick"
            aria-label="投票だけで決める"
          />
        }
      />,
    );
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    await userEvent.click(
      screen.getByRole("radio", { name: "投票だけで決める" }),
    );
    await click();
    await waitFor(() =>
      expect(m.push).toHaveBeenCalledWith(`/rooms/${ROOM}/start`),
    );
    expect(takePendingRoomRecipe(ROOM)).toBe("quick");
  });
  it("自分で組み立てた流れは、設定一式を開始待ちへ控え、カスタムで作ったと数える", async () => {
    sessionStorage.clear();
    const setup = { ...DEFAULT_ROOM_SETUP, noteStyle: "bubble" as const };
    render(
      <CreateRoomSection
        currentUserId={USER}
        recipePicker={
          <input type="hidden" name="setup" value={JSON.stringify(setup)} />
        }
      />,
    );
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    await click();
    await waitFor(() =>
      expect(m.push).toHaveBeenCalledWith(`/rooms/${ROOM}/start`),
    );
    expect(takePendingRoomRecipe(ROOM)).toEqual({ kind: "custom", setup });
    expect(m.capture).toHaveBeenCalledWith("room_create_submitted", {
      start: "custom",
    });
  });
  it("作るとき、どの流れで作ったかだけを数え、テーマは送らない", async () => {
    render(<CreateRoomSection currentUserId={USER} />);
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    await userEvent.type(screen.getByRole("textbox"), "相談");
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
    expect(m.capture).toHaveBeenCalledWith("room_create_submitted", {
      start: "thorough",
    });
  });
  it("LP の付箋から引き継いだテーマで作ると、LP から始めたと 1 回だけ数える", async () => {
    sessionStorage.clear();
    saveHomeThemeDraft("朝、起きられない", "landing");
    render(<CreateRoomSection currentUserId={USER} />);
    await waitFor(() =>
      expect(screen.getByRole("textbox")).toHaveValue("朝、起きられない"),
    );
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
    expect(m.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "朝、起きられない" }),
    );
    expect(m.capture).toHaveBeenCalledWith("room_create_submitted", {
      start: "thorough",
      from: "landing",
    });
    expect(takeHomeThemeDraftOrigin("朝、起きられない")).toBeNull();
  });
  it("LP の付箋から引き継いだテーマをホームで書き換えて作ると、LP から始めたとは数えない", async () => {
    sessionStorage.clear();
    saveHomeThemeDraft("朝、起きられない", "landing");
    render(<CreateRoomSection currentUserId={USER} />);
    const input = screen.getByRole("textbox");
    await waitFor(() => expect(input).toHaveValue("朝、起きられない"));
    await userEvent.clear(input);
    await userEvent.type(input, "別の相談");
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
    expect(m.capture).toHaveBeenCalledWith("room_create_submitted", {
      start: "thorough",
    });
  });
  it("未送信の前回分を再送せず新しいIDと名前で作成する", async () => {
    const previous = { ...intent(), state: "prepared" as const };
    m.read.mockResolvedValue(previous);
    render(<CreateRoomSection currentUserId={USER} />);
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    await userEvent.type(screen.getByRole("textbox"), "次の相談");
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
    expect(m.create.mock.lastCall?.[0].requestId).not.toBe(previous.requestId);
    expect(m.create.mock.lastCall?.[0].name).toBe("次の相談");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
  it("前回成立した未開封のルームを開き、新しいルームを作らない", async () => {
    m.read.mockResolvedValue(intent());
    m.query.mockResolvedValue({
      ok: true,
      status: { kind: "ready", roomId: ROOM, acceptance: "open" },
    });
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() =>
      expect(m.push).toHaveBeenCalledWith(`/rooms/${ROOM}/start`),
    );
    expect(m.create).not.toHaveBeenCalled();
    expect(m.issue).not.toHaveBeenCalled();
  });
  it("すでに開いたルームの控えが残っていても新規作成する", async () => {
    const previous = {
      ...intent(),
      state: "known" as const,
      roomId: ROOM,
      unopened: true,
    };
    m.read.mockResolvedValue(previous);
    m.opened.mockReturnValue(true);
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
    expect(m.create.mock.lastCall?.[0].requestId).not.toBe(previous.requestId);
  });
  it.each(["closed", "expired"] as const)(
    "前回分が%sなら確認なしで新規作成する",
    async (state) => {
      m.read.mockResolvedValue({ ...intent(), state });
      render(<CreateRoomSection currentUserId={USER} />);
      await click();
      await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    },
  );
  it("結果不明の再試行では同じIDを送り、新しいIDを発行しない", async () => {
    m.create
      .mockResolvedValueOnce({
        ok: false,
        outcome: "unknown",
        error: "作成要求 internal-id",
      })
      .mockResolvedValue({ ok: true, roomId: ROOM });
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await screen.findByRole("status");
    expect(screen.getByRole("status")).not.toHaveTextContent(
      /作成要求|internal-id|参加状況|保存/,
    );
    expect(screen.getAllByRole("button")).toHaveLength(1);
    const first = m.create.mock.calls[0][0];
    await click("もう一度試す");
    await waitFor(() => expect(m.push).toHaveBeenCalled());
    expect(m.create).toHaveBeenNthCalledWith(2, first);
    expect(m.issue).toHaveBeenCalledOnce();
  });
  it("結果不明の控えを再送しても別のルームを発行しない", async () => {
    const previous = intent();
    m.read.mockResolvedValue(previous);
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() =>
      expect(m.create).toHaveBeenCalledWith({
        expectedPrincipal: USER,
        requestId: previous.requestId,
        name: previous.name,
      }),
    );
    expect(m.issue).not.toHaveBeenCalled();
  });
  it.each(["read", "save", "submitted", "receipt", "selected"] as const)(
    "%sの保存失敗でも作成と移動を試みる",
    async (operation) => {
      m[operation].mockRejectedValue(new Error("storage blocked"));
      render(<CreateRoomSection currentUserId={USER} />);
      await click();
      await waitFor(() => expect(m.push).toHaveBeenCalled());
      expect(m.create).toHaveBeenCalledOnce();
      expect(screen.queryByText(/保存設定|リセット/)).not.toBeInTheDocument();
    },
  );
  it("保存できず応答が途切れても同じ要求で再試行する", async () => {
    m.read.mockRejectedValue(new Error("blocked"));
    m.save.mockRejectedValue(new Error("blocked"));
    m.create
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ok: true, roomId: ROOM });
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await screen.findByRole("status");
    const first = m.create.mock.calls[0][0];
    await click("もう一度試す");
    await waitFor(() => expect(m.push).toHaveBeenCalled());
    expect(m.create).toHaveBeenNthCalledWith(2, first);
    expect(m.issue).toHaveBeenCalledOnce();
  });
  it("移動失敗後も同じルームへ再試行し二重作成しない", async () => {
    m.push.mockImplementationOnce(() => {
      throw new Error("navigation failed");
    });
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await screen.findByRole("status");
    await click("もう一度試す");
    await waitFor(() => expect(m.push).toHaveBeenCalledTimes(2));
    expect(m.create).toHaveBeenCalledOnce();
    expect(m.issue).toHaveBeenCalledOnce();
  });
  it("別タブが保存した成功結果があれば再送しない", async () => {
    const previous = intent();
    m.read.mockResolvedValue(previous);
    m.submitted.mockResolvedValue({
      ...previous,
      state: "known",
      roomId: ROOM,
    });
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() => expect(m.push).toHaveBeenCalled());
    expect(m.create).not.toHaveBeenCalled();
    expect(m.issue).not.toHaveBeenCalled();
  });
  it("利用者切替前の遅い成功は切替後の画面を移動しない", async () => {
    let resolve!: (v: unknown) => void;
    m.create.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const view = render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalled());
    view.rerender(<CreateRoomSection currentUserId={OTHER} />);
    await act(async () => resolve({ ok: true, roomId: ROOM }));
    expect(m.push).not.toHaveBeenCalled();
    expect(sockets.discard).toHaveBeenCalledWith(
      expect.stringContaining(`/api/rooms/${ROOM}/ws`),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "新しいルームを作成" }),
      ).toBeEnabled(),
    );
  });
  it("別タブで選択が変わった後の応答では移動しない", async () => {
    let resolve!: (v: unknown) => void;
    m.create.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalled());
    m.selected.mockResolvedValue(false);
    await act(async () => resolve({ ok: true, roomId: ROOM }));
    expect(m.push).not.toHaveBeenCalled();
  });
});

it.each(["unavailable", "completed"] as const)(
  "前回の未開封ルームが%sなら古いルームへ移動せず新規作成する",
  async (status) => {
    const previous = {
      ...intent(),
      state: "known" as const,
      roomId: ROOM,
      unopened: true,
    };
    m.read.mockResolvedValue(previous);
    m.returnTo.mockResolvedValueOnce(
      status === "unavailable"
        ? { kind: "unavailable_room" }
        : { kind: "ready", href: `/completed-rooms/${ROOM}` },
    );
    render(<CreateRoomSection currentUserId={USER} />);
    await click();
    await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
    expect(m.create.mock.lastCall?.[0].requestId).not.toBe(previous.requestId);
    expect(m.push).not.toHaveBeenCalledWith(`/completed-rooms/${ROOM}`);
  },
);

it("再ログイン中も作成カードとルーム名を保持し、戻ると入力を再開できる", async () => {
  m.create.mockResolvedValue({ ok: false, reason: "reauth_required" });
  render(<CreateRoomSection currentUserId={USER} />);
  const input = await screen.findByLabelText("テーマ（任意）");
  await waitFor(() => expect(input).toBeEnabled());
  await userEvent.type(input, "新サービスの相談");
  await click();
  await screen.findByRole("button", { name: "Googleでログインして続ける" });
  expect(screen.getByTestId("home-create-room")).toBeInTheDocument();
  expect(screen.getByLabelText("テーマ（任意）")).toHaveValue(
    "新サービスの相談",
  );
  await userEvent.click(screen.getByRole("button", { name: "戻る" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("テーマ（任意）")).toHaveValue(
    "新サービスの相談",
  );
  expect(m.push).not.toHaveBeenCalled();
});

it("共通表示名が未設定でも設定ダイアログを出さず、作成を続ける", async () => {
  vi.mocked(loadDisplayName).mockResolvedValueOnce({ ok: true, name: null });
  render(<CreateRoomSection currentUserId={USER} />);
  await click();
  await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
  expect(
    screen.queryByRole("dialog", { name: "表示名を設定" }),
  ).not.toBeInTheDocument();
  expect(loadDisplayName).not.toHaveBeenCalled();
});

it("通常の作成中は回復案内を出さず、成功後も移動まで名前と準備中を保持する", async () => {
  let resolveCreate!: (value: { ok: true; roomId: string }) => void;
  m.create.mockReturnValue(
    new Promise((resolve) => {
      resolveCreate = resolve;
    }),
  );
  render(<CreateRoomSection currentUserId={USER} />);
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  await userEvent.type(screen.getByRole("textbox"), "新サービスの相談");
  await click();
  await waitFor(() => expect(m.create).toHaveBeenCalledOnce());
  expect(
    screen.queryByText(/準備したルーム|移動が途中/),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "新しいルームを作成" }),
  ).not.toBeInTheDocument();
  await act(async () => resolveCreate({ ok: true, roomId: ROOM }));
  await waitFor(() => expect(m.push).toHaveBeenCalledOnce());
  expect(screen.getByRole("textbox")).toHaveValue("新サービスの相談");
  expect(screen.getByRole("button", { name: "準備中…" })).toBeDisabled();
});

describe("作成を押した後の開始待ち", () => {
  const opening = <p>開始待ち</p>;

  it("押したらすぐ開始待ちを出し、移動まで出したままにする", async () => {
    let issue = (_: unknown) => {};
    m.issue.mockReturnValue(
      new Promise((resolve) => {
        issue = resolve;
      }),
    );
    render(<CreateRoomSection currentUserId={USER} opening={opening} />);
    expect(screen.queryByText("開始待ち")).not.toBeInTheDocument();
    await click();
    expect(screen.getByText("開始待ち")).toBeInTheDocument();
    expect(m.create).not.toHaveBeenCalled();
    await act(async () => issue({ ok: true, issued: issueCreationId() }));
    await waitFor(() => expect(m.push).toHaveBeenCalledOnce());
    expect(screen.getByText("開始待ち")).toBeInTheDocument();
  });

  it("置き場所を渡すと、作成の欄の外のその場所に出す", async () => {
    render(
      <>
        <CreateRoomSection
          currentUserId={USER}
          opening={opening}
          openingContainerId="opening-host"
        />
        <div id="opening-host" />
      </>,
    );
    await click();
    expect(document.getElementById("opening-host")).toHaveTextContent(
      "開始待ち",
    );
    await waitFor(() => expect(m.push).toHaveBeenCalledOnce());
  });

  it("作れなかったら開始待ちを消し、ホームでやり直せる", async () => {
    m.create.mockResolvedValue({ ok: false, outcome: "unknown", error: "x" });
    render(<CreateRoomSection currentUserId={USER} opening={opening} />);
    await click();
    expect(await screen.findByText(/もう一度お試し/)).toBeInTheDocument();
    expect(screen.queryByText("開始待ち")).not.toBeInTheDocument();
  });

  it("前回の続きを開くときは、開始待ちとは限らないので出さない", async () => {
    m.read.mockResolvedValue({
      ...intent(),
      state: "known",
      roomId: ROOM,
      unopened: true,
    });
    let arrive = (_: unknown) => {};
    m.returnTo.mockReturnValue(
      new Promise((resolve) => {
        arrive = resolve;
      }),
    );
    render(<CreateRoomSection currentUserId={USER} opening={opening} />);
    await click();
    await waitFor(() => expect(m.returnTo).toHaveBeenCalled());
    expect(screen.queryByText("開始待ち")).not.toBeInTheDocument();
    await act(async () => arrive({ kind: "ready", href: `/rooms/${ROOM}` }));
    expect(m.push).toHaveBeenCalledOnce();
  });
});

it("移動が完了しない場合は保存済みの同じルームへ再試行できる", async () => {
  const { result } = renderHook(() => useRoomCreation(USER));
  await waitFor(() => expect(result.current.pending).toBe(false));
  vi.useFakeTimers();
  try {
    await act(async () => result.current.onSubmit("相談"));
    expect(m.push).toHaveBeenCalledOnce();
    expect(result.current.pending).toBe(true);
    act(() => result.current.onSubmit("別のルーム"));
    expect(m.issue).toHaveBeenCalledOnce();
    expect(result.current.opening).toBe(true);
    act(() => vi.advanceTimersByTime(15_000));
    expect(result.current.pending).toBe(false);
    expect(result.current.opening).toBe(false);
    expect(result.current.message).toContain("もう一度");
    await act(async () => result.current.onSubmit(""));
    expect(m.create).toHaveBeenCalledOnce();
    expect(m.issue).toHaveBeenCalledOnce();
    expect(m.push).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("参加中の新規作成でも確認なしでロビーへ進む", async () => {
  m.create.mockResolvedValue({
    ok: true,
    roomId: ROOM,
    operationId: "move",
    exitedRoomNames: ["前の相談"],
  });
  render(<CreateRoomSection currentUserId={USER} />);
  await click();
  await waitFor(() => expect(m.push).toHaveBeenCalled());
  expect(
    screen.queryByRole("button", { name: /退出して|キャンセル/ }),
  ).not.toBeInTheDocument();
});

it("旧作成K1の処理を再開しても新作成K2の控えへ結果を記録しない", async () => {
  const k2 = intent();
  const k1 = "55555555-5555-4555-8555-555555555555";
  m.read.mockResolvedValue(k2);
  m.create.mockResolvedValue({
    ok: false,
    outcome: "unknown",
    error: "前の作成が進行中です",
    pendingOperation: {
      kind: "pending",
      operationId: "22222222-2222-4222-8222-222222222222",
      progress: "joining",
      error: "前の作成が進行中です",
      target: {
        kind: "create",
        input: { requestId: k1, expectedPrincipal: USER, name: "前のルーム" },
      },
      targetName: "前のルーム",
    },
  });
  m.participationQuery.mockResolvedValue({ kind: "ready", roomId: ROOM });
  render(<CreateRoomSection currentUserId={USER} />);
  await click();
  await waitFor(() => expect(m.push).toHaveBeenCalled());
  expect(m.receipt).not.toHaveBeenCalled();
});

it("同じ作成要求の移動が成功した場合はその控えへ結果を記録する", async () => {
  const saved = intent();
  m.read.mockResolvedValue(saved);
  m.create.mockResolvedValue({
    ok: false,
    outcome: "unknown",
    error: "移動中",
    pendingOperation: {
      kind: "pending",
      operationId: "22222222-2222-4222-8222-222222222222",
      progress: "joining",
      error: "移動中",
      target: {
        kind: "create",
        input: {
          requestId: saved.requestId,
          expectedPrincipal: USER,
          name: saved.name,
        },
      },
      targetName: saved.name,
    },
  });
  m.participationQuery.mockResolvedValue({ kind: "ready", roomId: ROOM });
  render(<CreateRoomSection currentUserId={USER} />);
  await click();
  await waitFor(() =>
    expect(m.receipt).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ requestId: saved.requestId }),
      ROOM,
    ),
  );
});

it("別タブで未送信分の作成が成立していたら最新の控えを読み新規発行しない", async () => {
  const previous = { ...intent(), state: "prepared" as const };
  m.read.mockResolvedValueOnce(previous).mockResolvedValue({
    ...previous,
    state: "known",
    roomId: ROOM,
    unopened: true,
  });
  render(<CreateRoomSection currentUserId={USER} />);
  await click();
  await waitFor(() => expect(m.push).toHaveBeenCalled());
  expect(m.issue).not.toHaveBeenCalled();
  expect(m.create).not.toHaveBeenCalled();
});

it("保存中に別タブが選んだ使用済みルームへは移動せず再試行できる", async () => {
  m.save.mockResolvedValue({
    ...intent(),
    state: "known",
    roomId: ROOM,
    unopened: true,
  });
  m.opened.mockReturnValue(true);
  render(<CreateRoomSection currentUserId={USER} />);
  await click();
  await screen.findByRole("button", { name: "もう一度試す" });
  expect(m.create).not.toHaveBeenCalled();
  expect(m.push).not.toHaveBeenCalled();
});

it("前のルームからの移動を待って作成した場合も、選んだ流れの見本を作った部屋へ控える", async () => {
  sessionStorage.clear();
  m.create.mockImplementation(async (input) => ({
    ok: false,
    outcome: "unknown",
    error: "移動中です",
    pendingOperation: {
      kind: "pending",
      operationId: "22222222-2222-4222-8222-222222222222",
      progress: "joining",
      error: "移動中です",
      target: { kind: "create", input },
      targetName: "",
    },
  }));
  m.participationQuery.mockResolvedValue({ kind: "ready", roomId: ROOM });
  render(
    <CreateRoomSection
      currentUserId={USER}
      recipePicker={
        <input
          type="radio"
          name="recipe"
          value="express"
          aria-label="書いて決めるだけ"
        />
      }
    />,
  );
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  await userEvent.click(
    screen.getByRole("radio", { name: "書いて決めるだけ" }),
  );
  await click();
  await waitFor(() => expect(m.push).toHaveBeenCalled());
  expect(takePendingRoomRecipe(ROOM)).toBe("express");
});
