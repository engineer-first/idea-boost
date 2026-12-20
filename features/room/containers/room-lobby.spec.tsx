// RoomLobby（コンテナ）の統合テスト。
// フェイク WebSocket を注入し、start_phase 送信と phase:updated 受信の
// 両方向の配線を検証する。
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultFlowSteps, recommendedFlowSteps } from "@/contracts/flow-steps";
import { recipeConsultationFixture } from "@/contracts/recipe-consult.fixture";
import { getRoomRecipe } from "@/contracts/room-recipes";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import {
  savePendingRoomRecipe,
  takePendingRoomRecipe,
} from "@/lib/room-client/pending-room-recipe";

// useRouter の戻り値は毎レンダー同じ参照にする（effect の再実行ループ防止）。
const bindEntry = vi.hoisted(() => vi.fn());
vi.mock("@/features/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth")>()),
  bindRoomEntryContinuation: bindEntry,
}));
const navigationMocks = vi.hoisted(() => {
  const replace = vi.fn();
  return { replace, router: { replace } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => navigationMocks.router,
}));

const notifyMocks = vi.hoisted(() => ({
  roomDisbanded: vi.fn(),
}));

vi.mock("../logic/room-notify", () => ({
  roomNotify: {
    roomDisbanded: notifyMocks.roomDisbanded,
    roomDisbandedBySelf: vi.fn(),
  },
}));

import { Toaster } from "@/components/ui/sonner";
import type { RoomPhase } from "@/contracts/phase";
import { buildLobbyPhase, buildPhaseStep } from "@/contracts/phase.fixture";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { discardEarlyRoomSockets } from "@/lib/room-client/room-client";
import { RoomLobby } from "./room-lobby";

const ROOM_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOST_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";

it("13人目の本人も一覧から名前を編集でき、取消後は本人の名前へフォーカスを戻す", async () => {
  const initialMembers: ProtocolMember[] = Array.from(
    { length: 13 },
    (_, i) => ({
      userId:
        i === 12
          ? HOST_ID
          : `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, "0")}`,
      name: i === 12 ? "本人" : `参加者${i}`,
      color: "yellow",
    }),
  );
  renderStart({ initialMembers });
  const selfName = screen.getByRole("button", { name: "本人：表示名を変更" });
  fireEvent.click(selfName);
  expect(screen.getByRole("textbox", { name: "表示名" })).toHaveValue("本人");
  fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
  await waitFor(() => expect(selfName).toHaveFocus());
});

type Listener = (event: {
  data?: unknown;
  code?: number;
  reason?: string;
}) => void;

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  readyState = 0;
  sent: string[] = [];
  private listeners = new Map<string, Listener[]>();

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((item) => item !== listener),
    );
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
  }

  simulateOpen(): void {
    this.readyState = 1;
    this.emit("open", {});
  }

  simulateServerMessage(message: unknown): void {
    this.emit("message", { data: JSON.stringify(message) });
  }

  simulateDisbandedClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4001, reason: "room disbanded" });
  }

  private emit(
    type: string,
    event: { data?: unknown; code?: number; reason?: string },
  ): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function renderStart(
  options: {
    open?: boolean;
    currentUserId?: string;
    initialMembers?: ProtocolMember[];
    initialPhase?: RoomPhase;
    boardHref?: string;
    entryAdmission?: string;
    freshEntryForMs?: number;
    freshEntryUntil?: number;
    saveDisplayNameAction?: import("./room-lobby").RoomLobbyProps["saveDisplayNameAction"];
  } = {},
) {
  FakeWebSocket.instances = [];
  const factory = (url: string) =>
    new FakeWebSocket(url) as unknown as WebSocket;
  const view = render(
    <RoomLobby
      roomId={ROOM_ID}
      inviteCode="AB12CD"
      inviteUrl="https://idea-flow.example/invite/AB12CD"
      currentUserId={options.currentUserId ?? HOST_ID}
      initialPhase={options.initialPhase ?? buildLobbyPhase()}
      initialMembers={options.initialMembers ?? []}
      webSocketFactory={factory}
      boardHref={options.boardHref}
      entryAdmission={options.entryAdmission}
      freshEntryForMs={options.freshEntryForMs}
      freshEntryUntil={options.freshEntryUntil}
      saveDisplayNameAction={options.saveDisplayNameAction}
    />,
  );
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error("WebSocket が生成されていない");
  if (options.open !== false) {
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: options.initialMembers ?? [],
        phase: options.initialPhase ?? buildLobbyPhase(),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      });
    });
  }
  return { view, socket };
}

// 盤面へ移るときに先に張った接続を、次のテストの開始待ちが引き継がないようにする。
afterEach(() => discardEarlyRoomSockets());
afterEach(() => {
  vi.restoreAllMocks();
  navigationMocks.replace.mockReset();
  notifyMocks.roomDisbanded.mockReset();
});

function findSocket() {
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error("WebSocket が生成されていない");
  return socket;
}

it("顔の変更中はフォーカスを維持し、再送を防ぎ、確定後も同じボタンから操作できる", () => {
  const member: ProtocolMember = {
    userId: HOST_ID,
    name: "本人",
    color: "yellow",
    avatarId: "face-01",
  };
  const { socket } = renderStart({
    initialMembers: [member],
  });
  const button = screen.getByTestId("lobby-avatar-change");
  button.focus();
  fireEvent.click(button);
  expect(button).not.toBeDisabled();
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toHaveFocus();
  fireEvent.click(button);
  const messages = socket.sent
    .map((message) => JSON.parse(message))
    .filter((message) => message.type === "member:cycle-avatar");
  expect(messages).toHaveLength(1);
  act(() =>
    socket.simulateServerMessage({
      type: "member:avatar-updated",
      member: { ...member, avatarId: "face-02" },
      operationId: messages[0].operationId,
    }),
  );
  expect(button).not.toHaveAttribute("aria-disabled");
  expect(button).toHaveFocus();
  expect(screen.getByTestId("lobby-avatar-change")).toBe(button);
});

describe("RoomLobby の初期表示", () => {
  it("初期 members が空でも、ホストなら「開始する」ボタンが表示される", () => {
    renderStart();
    expect(screen.getByTestId("start-phase-button")).toBeInTheDocument();
  });

  it("初期 phase が lobby なら data-phase='lobby' を持つ", () => {
    renderStart();
    expect(screen.getByTestId("room-lobby-view")).toHaveAttribute(
      "data-phase",
      "lobby",
    );
  });

  it("isHost=false でも「開始する」ボタンを表示する", () => {
    renderStart({});
    expect(screen.getByTestId("start-phase-button")).toBeInTheDocument();
  });
});

describe("サーバーメッセージ → 画面反映", () => {
  it("snapshot.members でメンバー一覧が更新される", () => {
    const { socket } = renderStart();
    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [
          { userId: HOST_ID, name: "Host", color: "yellow" },
          { userId: MEMBER_ID, name: "Member", color: "green" },
        ],
        phase: buildLobbyPhase(),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    expect(screen.getAllByTestId("avatar")).toHaveLength(2);
  });

  it("snapshot.aiSeats の AI の席を、参加メンバーの並びに AI として出す", () => {
    const { socket } = renderStart();
    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [{ userId: HOST_ID, name: "Host", color: "yellow" }],
        aiSeats: [{ seatId: "33333333-3333-4333-8333-333333333333" }],
        phase: buildLobbyPhase(),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    expect(screen.getAllByTestId("lobby-ai-seat")).toHaveLength(1);
  });

  it("member_joined でメンバーが追加される", () => {
    const { socket } = renderStart();
    act(() =>
      socket.simulateServerMessage({
        type: "member_joined",
        member: { userId: MEMBER_ID, name: "Member", color: "yellow" },
      }),
    );
    expect(screen.getAllByTestId("avatar")).toHaveLength(1);
  });

  it("member_left を受信すると、退出者のアバターが消える", () => {
    const { socket } = renderStart({
      initialMembers: [
        { userId: HOST_ID, name: "Host", color: "yellow" },
        { userId: MEMBER_ID, name: "Taro", color: "green" },
      ],
    });
    act(() =>
      socket.simulateServerMessage({
        type: "member_left",
        userId: MEMBER_ID,
      }),
    );
    // 退出者は一覧から消える
    expect(screen.getAllByTestId("avatar")).toHaveLength(1);
  });

  it("解散による WS close で理由を通知して /home へ router.replace する", () => {
    const { socket } = renderStart({});
    act(() => socket.simulateDisbandedClose());
    expect(notifyMocks.roomDisbanded).not.toHaveBeenCalled();
    expect(navigationMocks.replace).toHaveBeenCalledWith("/home");
  });

  it("phase:updated: Step 1-1 を受信すると /rooms/[id] へ router.replace する", () => {
    renderStart();
    // snapshot でメンバー確定
    const socket = findSocket();
    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [{ userId: HOST_ID, name: "Host", color: "yellow" }],
        phase: buildLobbyPhase(),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(1),
      }),
    );
    expect(navigationMocks.replace).toHaveBeenCalledWith(`/rooms/${ROOM_ID}`);
  });
});

describe("ユーザー操作 → プロトコルメッセージ送信", () => {
  it("「開始する」クリックで start_phase が WS に送られる", () => {
    const { socket } = renderStart();
    fireEvent.click(screen.getByTestId("start-phase-button"));
    expect(socket.sent).toContain(JSON.stringify({ type: "start_phase" }));
  });

  it("「開始する」クリック直後は isStarting=true でボタンが disabled になる", () => {
    renderStart();
    fireEvent.click(screen.getByTestId("start-phase-button"));
    const button = screen.getByTestId("start-phase-button");
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("開始中…");
  });

  it("forbidden エラーが返ると isStarting が解除される", () => {
    const { socket } = renderStart();
    fireEvent.click(screen.getByTestId("start-phase-button"));
    expect(screen.getByTestId("start-phase-button")).toBeDisabled();
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "進行状態を変更する権限がありません。",
      }),
    );
    expect(screen.getByTestId("start-phase-button")).not.toBeDisabled();
  });

  it("開始の記録を保存できない失敗は、スタートを押し直せるようにして閉じるまで帯で出す", () => {
    const { socket } = renderStart();
    fireEvent.click(screen.getByTestId("start-phase-button"));
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message: "進行の記録を保存できませんでした。もう一度お試しください。",
      }),
    );
    expect(screen.getByTestId("start-phase-button")).not.toBeDisabled();
    expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
      "進行の記録を保存できませんでした。もう一度お試しください。",
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByTestId("board-failure-notice")).toBeNull();
  });

  it("非ホストも handleStart で start_phase を送る", () => {
    const { socket } = renderStart({});
    fireEvent.click(screen.getByTestId("start-phase-button"));
    expect(socket.sent).toContain(JSON.stringify({ type: "start_phase" }));
  });
});

it("開始後のボードURLを指定した場合は追従先を保持する", () => {
  renderStart({
    initialPhase: buildPhaseStep(1),
    boardHref: `/rooms/${ROOM_ID}?verify=follow`,
  });
  expect(navigationMocks.replace).toHaveBeenCalledWith(
    `/rooms/${ROOM_ID}?verify=follow`,
  );
});

it("本人表示から共通の改名APIを呼び、共有通知で全員の現在名を畳み込む", async () => {
  const member = {
    userId: HOST_ID,
    name: "元の名前",
    color: "yellow" as const,
  };
  let finish!: (value: { ok: true; name: string }) => void;
  const saveDisplayNameAction = vi.fn(
    () =>
      new Promise<{ ok: true; name: string }>((resolve) => {
        finish = resolve;
      }),
  );
  const { socket } = renderStart({
    initialMembers: [member],
    saveDisplayNameAction,
  });
  fireEvent.click(
    screen.getByRole("button", { name: "元の名前：表示名を変更" }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "表示名" }), {
    target: { value: "新しい表示名" },
  });
  fireEvent.click(screen.getByRole("button", { name: "保存する" }));
  expect(screen.getByTestId(`member-row-${HOST_ID}`)).toHaveTextContent(
    "元の名前",
  );
  expect(saveDisplayNameAction).toHaveBeenCalledWith({
    roomId: ROOM_ID,
    expectedPrincipal: HOST_ID,
    name: "新しい表示名",
  });
  act(() =>
    socket.simulateServerMessage({
      type: "member:renamed",
      member: { ...member, name: "新しい表示名" },
      operationId: crypto.randomUUID(),
    }),
  );
  await act(async () => finish({ ok: true, name: "新しい表示名" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "新しい表示名：表示名を変更" }),
  ).toBeInTheDocument();
});

it.each(["rejected", "unavailable"])(
  "盤面遷移の認証引継ぎが%sなら通常の入室入口で判断をやり直す",
  async (outcome) => {
    if (outcome === "rejected")
      bindEntry.mockRejectedValueOnce(new Error("offline"));
    else bindEntry.mockResolvedValueOnce(null);
    const { socket } = renderStart({ entryAdmission: "signed-admission" });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phaseRevision: 1,
        phase: buildPhaseStep(1),
      }),
    );
    await waitFor(() =>
      expect(navigationMocks.replace).toHaveBeenCalledWith(`/rooms/${ROOM_ID}`),
    );
  },
);

it("工程が進んだら、盤面へ移る前に盤面用の接続を張り始める", () => {
  const { socket } = renderStart();
  const before = FakeWebSocket.instances.length;
  act(() =>
    socket.simulateServerMessage({
      type: "phase:updated",
      phaseRevision: 1,
      phase: buildPhaseStep(1),
    }),
  );
  expect(FakeWebSocket.instances).toHaveLength(before + 1);
  expect(FakeWebSocket.instances.at(-1)?.url).toBe(socket.url);
  expect(navigationMocks.replace).toHaveBeenCalledWith(`/rooms/${ROOM_ID}`);
});

it("控えなしで盤面に入れる間は、認証引継ぎの往復を省いてすぐ盤面へ移る", () => {
  const { socket } = renderStart({
    entryAdmission: "signed-admission",
    freshEntryForMs: 10 * 60 * 1000,
  });
  act(() =>
    socket.simulateServerMessage({
      type: "phase:updated",
      phaseRevision: 1,
      phase: buildPhaseStep(1),
    }),
  );
  expect(navigationMocks.replace).toHaveBeenCalledWith(`/rooms/${ROOM_ID}`);
  expect(bindEntry).not.toHaveBeenCalled();
});

it("開いてから控えなしで入れる時間が過ぎたら、認証を引き継いで盤面へ移る", async () => {
  bindEntry.mockResolvedValueOnce("bound-entry");
  const { socket } = renderStart({
    entryAdmission: "signed-admission",
    freshEntryForMs: 10 * 60 * 1000,
  });
  const opened = Date.now();
  const clock = vi
    .spyOn(Date, "now")
    .mockImplementation(() => opened + 11 * 60 * 1000);
  try {
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phaseRevision: 1,
        phase: buildPhaseStep(1),
      }),
    );
    await waitFor(() =>
      expect(navigationMocks.replace).toHaveBeenCalledWith(
        `/rooms/${ROOM_ID}?entry=bound-entry`,
      ),
    );
  } finally {
    clock.mockRestore();
  }
});

it("古い開始待ちを開き直しても、サーバーの期限を過ぎていれば認証を引き継ぐ", async () => {
  bindEntry.mockResolvedValueOnce("bound-entry");
  const { socket } = renderStart({
    entryAdmission: "signed-admission",
    freshEntryForMs: 10 * 60 * 1000,
    freshEntryUntil: Date.now() - 1000,
  });
  act(() =>
    socket.simulateServerMessage({
      type: "phase:updated",
      phaseRevision: 1,
      phase: buildPhaseStep(1),
    }),
  );
  await waitFor(() =>
    expect(navigationMocks.replace).toHaveBeenCalledWith(
      `/rooms/${ROOM_ID}?entry=bound-entry`,
    ),
  );
});

it("控えなしで入れる時間を過ぎていたら、認証を引き継いで盤面へ移る", async () => {
  bindEntry.mockResolvedValueOnce("bound-entry");
  const { socket } = renderStart({
    entryAdmission: "signed-admission",
    freshEntryForMs: 0,
  });
  act(() =>
    socket.simulateServerMessage({
      type: "phase:updated",
      phaseRevision: 1,
      phase: buildPhaseStep(1),
    }),
  );
  await waitFor(() =>
    expect(navigationMocks.replace).toHaveBeenCalledWith(
      `/rooms/${ROOM_ID}?entry=bound-entry`,
    ),
  );
});

it("開始成功後は移動が完了するまで開始中を維持する", () => {
  const { socket } = renderStart();
  fireEvent.click(screen.getByTestId("start-phase-button"));
  act(() =>
    socket.simulateServerMessage({
      type: "phase:updated",
      phaseRevision: 1,
      phase: buildPhaseStep(1),
    }),
  );
  expect(navigationMocks.replace).toHaveBeenCalled();
  expect(screen.getByTestId("start-phase-button")).toBeDisabled();
  expect(screen.getByTestId("start-phase-button")).toHaveTextContent("開始中…");
});

describe("開始待ちのテーマ見出し", () => {
  it("ルームの状態が届く前は「テーマ未設定」を出さず、届いたテーマを表示する", () => {
    const { socket } = renderStart({ open: false });
    expect(screen.queryByText("テーマ未設定")).not.toBeInTheDocument();
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        roomName: "J05",
      });
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "J05" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("テーマ未設定")).not.toBeInTheDocument();
  });

  it("テーマを付けずに作ったルームは、状態が届いた後に「テーマ未設定」と表示する", () => {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        roomName: null,
      });
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "テーマ未設定" }),
    ).toBeInTheDocument();
  });
});

describe("開始待ちの画面の通知", () => {
  it("開始待ちの画面にいる間は通知を上中央に出し、右下の「スタート」「退出する」に重ねない。画面を離れると右下へ戻す", async () => {
    const toaster = render(<Toaster />);
    const { view } = renderStart();
    act(() => {
      toast.success("朝の相談から退出しました");
    });
    await waitFor(() => {
      const list = document.querySelector("[data-sonner-toaster]");
      expect(list).toHaveAttribute("data-y-position", "top");
      expect(list).toHaveAttribute("data-x-position", "center");
    });

    view.unmount();
    await waitFor(() => {
      const list = document.querySelector("[data-sonner-toaster]");
      expect(list).toHaveAttribute("data-y-position", "bottom");
      expect(list).toHaveAttribute("data-x-position", "right");
    });
    act(() => {
      toast.dismiss();
    });
    toaster.unmount();
  });
});

describe("前のルームから抜けて入ったとき", () => {
  it("案内を上の欄に出し、閉じると消える", async () => {
    const { RoomArrivalContext } = await import("@/features/auth");
    const onDismiss = vi.fn();
    FakeWebSocket.instances = [];
    render(
      <RoomArrivalContext.Provider
        value={{ message: "朝の相談から退出しました", onDismiss }}
      >
        <RoomLobby
          roomId={ROOM_ID}
          inviteCode="AB12CD"
          inviteUrl="https://idea-flow.example/invite/AB12CD"
          currentUserId={HOST_ID}
          initialPhase={buildLobbyPhase()}
          initialMembers={[]}
          webSocketFactory={(url) =>
            new FakeWebSocket(url) as unknown as WebSocket
          }
        />
      </RoomArrivalContext.Provider>,
    );
    act(() => {
      const socket = FakeWebSocket.instances.at(-1);
      socket?.simulateOpen();
      socket?.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      });
    });
    expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
      "朝の相談から退出しました",
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("失敗が出たら案内は片付け、失敗を閉じても古い案内を出し直さない", async () => {
    const { RoomArrivalContext } = await import("@/features/auth");
    const onDismiss = vi.fn();
    FakeWebSocket.instances = [];
    render(
      <RoomArrivalContext.Provider
        value={{ message: "朝の相談から退出しました", onDismiss }}
      >
        <RoomLobby
          roomId={ROOM_ID}
          inviteCode="AB12CD"
          inviteUrl="https://idea-flow.example/invite/AB12CD"
          currentUserId={HOST_ID}
          initialPhase={buildLobbyPhase()}
          initialMembers={[]}
          webSocketFactory={(url) =>
            new FakeWebSocket(url) as unknown as WebSocket
          }
        />
      </RoomArrivalContext.Provider>,
    );
    act(() => {
      const socket = FakeWebSocket.instances.at(-1);
      socket?.simulateOpen();
      socket?.simulateServerMessage({
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message: "進行の記録を保存できませんでした。",
      });
    });
    expect(onDismiss).toHaveBeenCalled();
  });
});

describe("ステップの時間の打ち替え", () => {
  function openWithStepMinutes() {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: { "2-1": 4 },
      });
    });
    return socket;
  }

  it("打ち替えた時間を送り、ほかの参加者が変えた時間も表示する", () => {
    const socket = openWithStepMinutes();
    const field = screen.getByRole("spinbutton", {
      name: "1-1 自分の課題（個人）の時間（分）",
    });
    expect(
      screen.getByRole("spinbutton", {
        name: "2-1 課題に対する問い（個人）の時間（分）",
      }),
    ).toHaveValue("4");
    act(() => {
      field.focus();
    });
    fireEvent.change(field, { target: { value: "7" } });
    act(() => {
      field.blur();
    });
    const sent = socket.sent
      .map((data) => JSON.parse(data))
      .find((message) => message.type === "room:step-minutes");
    expect(sent).toMatchObject({ step: "1-1", minutes: 7 });

    act(() => {
      socket.simulateServerMessage({
        type: "room:step-minutes-changed",
        stepMinutes: { "1-1": 7, "2-1": 4, "3-3": 12 },
        operationId: crypto.randomUUID(),
      });
    });
    expect(field).toHaveValue("7");
    expect(
      screen.getByRole("spinbutton", {
        name: "3-3 価値×実現のしやすさで評価の時間（分）",
      }),
    ).toHaveValue("12");
  });

  it("断られたら元の時間に戻し、状態が届き直すまで帯で知らせる", () => {
    const socket = openWithStepMinutes();
    const field = screen.getByRole("spinbutton", {
      name: "2-1 課題に対する問い（個人）の時間（分）",
    });
    act(() => {
      field.focus();
    });
    fireEvent.change(field, { target: { value: "9" } });
    act(() => {
      field.blur();
    });
    const sent = socket.sent
      .map((data) => JSON.parse(data))
      .find((message) => message.type === "room:step-minutes");
    act(() => {
      socket.simulateServerMessage({
        type: "error",
        operationId: sent.operationId,
        code: "forbidden",
        message: "時間を変えられません。",
      });
    });
    expect(field).toHaveValue("4");
    expect(screen.getByTestId("board-failure-notice")).toBeInTheDocument();

    // 状態が届き直したら、もう失敗していないので帯を消す。
    act(() => {
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: { "2-1": 4 },
      });
    });
    expect(screen.queryByTestId("board-failure-notice")).toBeNull();
  });

  it("5 秒を過ぎてから通ったと届いたら、失敗の帯を消す", () => {
    vi.useFakeTimers();
    try {
      const socket = openWithStepMinutes();
      const field = screen.getByRole("spinbutton", {
        name: "2-1 課題に対する問い（個人）の時間（分）",
      });
      act(() => {
        field.focus();
      });
      fireEvent.change(field, { target: { value: "9" } });
      act(() => {
        field.blur();
      });
      const sent = socket.sent
        .map((data) => JSON.parse(data))
        .find((message) => message.type === "room:step-minutes");
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByTestId("board-failure-notice")).toBeInTheDocument();
      act(() => {
        socket.simulateServerMessage({
          type: "room:step-minutes-changed",
          stepMinutes: { "2-1": 9 },
          operationId: sent.operationId,
        });
      });
      expect(screen.queryByTestId("board-failure-notice")).toBeNull();
      expect(field).toHaveValue("9");
    } finally {
      vi.useRealTimers();
    }
  });

  it("待ちを過ぎた後に別の失敗の帯へ替わっていたら、遅れて通っても消さない", () => {
    vi.useFakeTimers();
    try {
      const socket = openWithStepMinutes();
      const field = screen.getByRole("spinbutton", {
        name: "2-1 課題に対する問い（個人）の時間（分）",
      });
      act(() => {
        field.focus();
      });
      fireEvent.change(field, { target: { value: "9" } });
      act(() => {
        field.blur();
      });
      const sent = socket.sent
        .map((data) => JSON.parse(data))
        .find((message) => message.type === "room:step-minutes");
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      act(() => {
        socket.simulateServerMessage({
          type: "error",
          code: "invalid-message",
          kind: "failure",
          message: "進行の記録を保存できませんでした。",
        });
      });
      act(() => {
        socket.simulateServerMessage({
          type: "room:step-minutes-changed",
          stepMinutes: { "2-1": 9 },
          operationId: sent.operationId,
        });
      });
      expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
        "進行の記録を保存できませんでした。",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("時間を扱えないサーバーにつながっている間は、打ち替えられない", () => {
    renderStart();
    for (const field of screen.getAllByRole("spinbutton", {
      name: /の時間（分）$/,
    }))
      expect(field).toBeDisabled();
  });
});

describe("ステップを並べ替える（ADR 0045）", () => {
  function openWithSteps(flowSteps: ReturnType<typeof defaultFlowSteps>) {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
        startPhase: 1,
        flowSteps,
      });
    });
    const sent = () => socket.sent.map((data) => JSON.parse(data));
    return { sent };
  }
  const rowOf = (key: string) => {
    const row = screen
      .getByTestId("lobby-flow-guide")
      .querySelector<HTMLElement>(`li[data-flow-step="${key}"]`);
    if (!row) throw new Error(`${key} の行が無い`);
    return row;
  };

  it("Alt＋↓で動かした並びを RoomDO へ送る", async () => {
    const { sent } = openWithSteps(defaultFlowSteps([], 1));
    rowOf("1-3").focus();
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    const arranged = sent().filter(
      (message) => message.type === "room:flow-steps",
    );
    expect(arranged).toHaveLength(1);
    expect(
      arranged[0].steps.slice(0, 5).map((step: { id: string }) => step.id),
    ).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
  });

  it("おすすめの並びに戻すと、外したステップも戻し、問いのグループ化を持つ並びを送る", async () => {
    const moved = defaultFlowSteps(["3-3"], 1);
    const index = moved.findIndex((step) => step.id === "1-3");
    [moved[index], moved[index + 1]] = [moved[index + 1], moved[index]];
    const { sent } = openWithSteps(moved);
    await userEvent.click(
      screen.getByRole("button", { name: "おすすめの並びに戻す" }),
    );
    expect(
      sent().filter((message) => message.type === "room:flow-steps"),
    ).toEqual([expect.objectContaining({ steps: recommendedFlowSteps(1) })]);
  });

  it("動かした行を元の位置へ戻して既定の順になったら、外したステップとして送り、返事を待つ間もその並びで見せ、次の操作も古い並びを送らない", async () => {
    const moved = defaultFlowSteps([], 1);
    const index = moved.findIndex((step) => step.id === "1-3");
    [moved[index], moved[index + 1]] = [moved[index + 1], moved[index]];
    const { sent } = openWithSteps(moved);
    rowOf("1-3").focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    const order = () =>
      Array.from(
        screen
          .getByTestId("lobby-flow-guide")
          .querySelectorAll<HTMLElement>("li[data-flow-step]"),
      ).map((item) => item.dataset.flowStep);
    expect(order()).toEqual([
      "1-1",
      "1-2",
      "1-3",
      "1-4",
      "1-5",
      "2-1",
      "2-2",
      "2-3",
      "2-4",
      "3-1",
      "3-2",
      "3-3",
      "3-4",
      "3-5",
    ]);
    await userEvent.click(
      screen.getByRole("button", { name: "1-4 投票を外す" }),
    );
    expect(
      sent().filter((message) => message.type === "room:flow-steps"),
    ).toEqual([]);
    expect(
      sent()
        .filter((message) => message.type === "room:skipped-steps")
        .at(-1),
    ).toEqual(expect.objectContaining({ skippedSteps: ["1-4"] }));
  });
});

describe("並べ替えと、ほかの入口から当てた流れ（ADR 0045）", () => {
  afterEach(() => sessionStorage.clear());
  const moved = () => {
    const steps = defaultFlowSteps([], 1);
    const index = steps.findIndex((step) => step.id === "1-3");
    [steps[index], steps[index + 1]] = [steps[index + 1], steps[index]];
    return steps;
  };
  function open(extra: Record<string, unknown> = {}) {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
        boardFeatures: { pen: true },
        startPhase: 1,
        ideaMapSettings: { axisLabels: null, background: "grid" },
        noteStyle: "sticky",
        flowSteps: defaultFlowSteps([], 1),
        ...extra,
      });
    });
    return () =>
      socket.sent
        .map((data) => JSON.parse(data))
        .filter((message) => message.type.startsWith("room:"));
  }
  const order = () =>
    Array.from(
      screen
        .getByTestId("lobby-flow-guide")
        .querySelectorAll<HTMLElement>('li[data-flow-step^="1-"]'),
    ).map((item) => item.dataset.flowStep);

  it("自分で組み立てた流れで並べ替えていたら、作った本人の開始待ちで、並びを送る", () => {
    savePendingRoomRecipe(ROOM_ID, {
      kind: "custom",
      setup: { ...DEFAULT_ROOM_SETUP, steps: moved() },
    });
    const sent = open();
    expect(
      sent()
        .filter((message) => message.type === "room:flow-steps")
        .map((message) =>
          message.steps.slice(0, 5).map((step: { id: string }) => step.id),
        ),
    ).toEqual([["1-1", "1-2", "1-4", "1-3", "1-5"]]);
  });

  it("並べ替えたルームで AI の流れを当てると、外すステップが同じでも送り直して並べ替えをやめる", () => {
    // RoomDO の外したステップは、並べ替えでは書き換わらない（古いまま）。
    const sent = open({
      skippedSteps: ["1-3", "3-3"],
      flowSteps: moved(),
      recipeConsult: {
        remaining: 1,
        consultations: [recipeConsultationFixture],
      },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "どんな場面？" }), {
      target: { value: "文化祭" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に相談" }));
    const card = screen.getByRole("group", { name: /投票だけで決める/ });
    fireEvent.click(
      within(card).getByRole("button", { name: "この流れにする" }),
    );
    expect(
      sent().filter((message) => message.type === "room:skipped-steps"),
    ).toEqual([expect.objectContaining({ skippedSteps: ["1-3", "3-3"] })]);
  });

  it("並べ替えたルームでは、外したステップと時間がそろう見本も、今の流れとして示さない", () => {
    const quick = getRoomRecipe("quick");
    open({
      skippedSteps: quick.skippedSteps,
      stepMinutes: quick.stepMinutes,
      flowSteps: moved(),
      recipeConsult: {
        remaining: 1,
        consultations: [recipeConsultationFixture],
      },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "どんな場面？" }), {
      target: { value: "文化祭" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に相談" }));
    const card = screen.getByRole("group", { name: /投票だけで決める/ });
    expect(
      within(card).getByRole("button", { name: "この流れにする" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("アイデアから始めて並べ替えた流れで作ったら、始めるフェーズの返事を待つ間も、組み立てた並びを見せる", () => {
    const steps = defaultFlowSteps([], 3);
    const index = steps.findIndex((step) => step.id === "3-3");
    [steps[index], steps[index + 1]] = [steps[index + 1], steps[index]];
    savePendingRoomRecipe(ROOM_ID, {
      kind: "custom",
      setup: { ...DEFAULT_ROOM_SETUP, startPhase: 3, steps },
    });
    open();
    expect(
      Array.from(
        screen
          .getByTestId("lobby-flow-guide")
          .querySelectorAll<HTMLElement>('li[data-flow-step^="3-"]'),
      ).map((item) => item.dataset.flowStep),
    ).toEqual(["3-1", "3-2", "3-4", "3-3", "3-5"]);
  });

  it("並べ替えの返事を待つ間にアイデアから始めると、返事を待つ間もアイデアの既定の並びを見せる", async () => {
    open();
    screen
      .getByTestId("lobby-flow-guide")
      .querySelector<HTMLElement>('li[data-flow-step="3-4"]')
      ?.focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    fireEvent.click(screen.getByRole("radio", { name: "アイデアだけ出す" }));
    expect(
      Array.from(
        screen
          .getByTestId("lobby-flow-guide")
          .querySelectorAll<HTMLElement>("li[data-flow-step]"),
      ).map((item) => item.dataset.flowStep),
    ).toEqual(["3-1", "3-2", "3-3", "3-4", "3-5"]);
  });

  it("並べ替えの返事を待つ間に AI の流れを当てたら、当てた流れを見せる", async () => {
    open({
      recipeConsult: {
        remaining: 1,
        consultations: [recipeConsultationFixture],
      },
    });
    const row = screen
      .getByTestId("lobby-flow-guide")
      .querySelector<HTMLElement>('li[data-flow-step="1-4"]');
    row?.focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(order()).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
    fireEvent.change(screen.getByRole("textbox", { name: "どんな場面？" }), {
      target: { value: "文化祭" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に相談" }));
    const card = screen.getByRole("group", { name: /投票だけで決める/ });
    fireEvent.click(
      within(card).getByRole("button", { name: "この流れにする" }),
    );
    // 見本は 1-3 と 3-3 を外す。返事を待つ間も、並べ替えた古い並び（1-3 が残る）は見せない。
    expect(order()).toEqual(["1-1", "1-2", "1-4", "1-5"]);
  });
});

describe("作るときに選んだ流れの見本", () => {
  afterEach(() => sessionStorage.clear());

  it("作った本人の開始待ちで、外すステップと時間を 1 回だけ送る", () => {
    savePendingRoomRecipe(ROOM_ID, "express");
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
      });
    });
    const sent = socket.sent.map((data) => JSON.parse(data));
    expect(
      sent.filter((message) => message.type === "room:skipped-steps"),
    ).toEqual([
      expect.objectContaining({
        skippedSteps: ["1-3", "1-4", "2-3", "3-3", "3-4"],
      }),
    ]);
    expect(
      sent.filter((message) => message.type === "room:step-minutes"),
    ).toContainEqual(expect.objectContaining({ step: "1-2", minutes: 2 }));
  });

  it("作るときにアイデアだけ出すを選んだら、作った本人の開始待ちでアイデアから始めるにする", () => {
    savePendingRoomRecipe(ROOM_ID, "ideas-only");
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
        boardFeatures: { pen: true },
        startPhase: 1,
      });
    });
    const sent = socket.sent.map((data) => JSON.parse(data));
    expect(
      sent.filter((message) => message.type === "room:start-phase"),
    ).toEqual([expect.objectContaining({ startPhase: 3 })]);
    expect(
      sent.filter(
        (message) =>
          message.type === "room:skipped-steps" ||
          message.type === "room:step-minutes" ||
          message.type === "room:board-mode",
      ),
    ).toEqual([]);
  });

  it("自分で組み立てた流れで作ったら、作った本人の開始待ちで、既定と違う設定だけを送る", () => {
    savePendingRoomRecipe(ROOM_ID, {
      kind: "custom",
      setup: {
        ...DEFAULT_ROOM_SETUP,
        startPhase: 3,
        skippedSteps: ["3-3"],
        stepMinutes: { "3-1": 8 },
        ideaMapSettings: {
          axisLabels: { y: "効果", x: "手軽さ" },
          background: "cross",
        },
        noteStyle: "bubble",
      },
    });
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
        boardFeatures: { pen: true },
        startPhase: 1,
        ideaMapSettings: { axisLabels: null, background: "grid" },
        noteStyle: "sticky",
      });
    });
    const sent = socket.sent
      .map((data) => JSON.parse(data))
      .filter((message) => message.type.startsWith("room:"));
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "room:start-phase", startPhase: 3 }),
        expect.objectContaining({
          type: "room:skipped-steps",
          skippedSteps: ["3-3"],
        }),
        expect.objectContaining({
          type: "room:step-minutes",
          step: "3-1",
          minutes: 8,
        }),
        expect.objectContaining({
          type: "room:idea-map-settings",
          settings: {
            axisLabels: { y: "効果", x: "手軽さ" },
            background: "cross",
          },
        }),
        expect.objectContaining({
          type: "room:note-style",
          noteStyle: "bubble",
        }),
      ]),
    );
    expect(sent.map((message) => message.type)).not.toContain(
      "room:board-mode",
    );
    expect(sent.map((message) => message.type)).not.toContain(
      "room:board-features",
    );
  });

  it("始めるフェーズを扱えないサーバーの間は、アイデアだけ出すの控えを消さずに残す", () => {
    savePendingRoomRecipe(ROOM_ID, "ideas-only");
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
        boardFeatures: { pen: true },
      });
    });
    expect(takePendingRoomRecipe(ROOM_ID)).toBe("ideas-only");
  });

  it("作るときにフリーボードを選んだら、作った本人の開始待ちでフリーボードに切り替える", () => {
    savePendingRoomRecipe(ROOM_ID, "free-board");
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode: "flow",
        boardFeatures: { pen: true },
      });
    });
    const sent = socket.sent.map((data) => JSON.parse(data));
    expect(
      sent.filter((message) => message.type === "room:board-mode"),
    ).toEqual([expect.objectContaining({ boardMode: "free" })]);
    expect(
      sent.filter((message) => message.type === "room:skipped-steps"),
    ).toEqual([]);
  });
});

describe("開始待ちで AI に流れを相談する", () => {
  function openWithConsult() {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        ideaMapSettings: { axisLabels: null, background: "grid" },
        recipeConsult: {
          remaining: 1,
          consultations: [recipeConsultationFixture],
        },
      });
    });
    return socket;
  }

  it("場面を送り、返ってきたカードを選ぶと流れと 2 軸の名前を開始待ちの設定として送る", () => {
    const socket = openWithConsult();
    fireEvent.change(screen.getByRole("textbox", { name: "どんな場面？" }), {
      target: { value: "文化祭" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に相談" }));
    const card = screen.getByRole("group", { name: /投票だけで決める/ });
    fireEvent.click(
      within(card).getByRole("button", { name: "この流れにする" }),
    );
    const sent = socket.sent.map((data) => JSON.parse(data));
    expect(sent).toContainEqual(
      expect.objectContaining({ type: "room:recipe-consult", scene: "文化祭" }),
    );
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: "room:skipped-steps",
        skippedSteps: ["1-3", "3-3"],
      }),
    );
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: "room:idea-map-settings",
        settings: {
          axisLabels: { y: "面白さ", x: "準備の軽さ" },
          background: "grid",
        },
      }),
    );
  });

  it("相談を扱えないサーバーでは相談の欄を出さない", () => {
    renderStart();
    expect(screen.queryByRole("button", { name: "AI に相談" })).toBeNull();
  });
});

describe("開始待ちで進め方を選ぶ", () => {
  function openWithBoardMode(boardMode?: "flow" | "free") {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        ...(boardMode
          ? { boardMode, boardFeatures: { pen: true }, noteStyle: "sticky" }
          : {}),
      });
    });
    return socket;
  }

  it("フリーボードを選ぶと送り、選んだ間は全体の流れのステップを出さない", () => {
    const socket = openWithBoardMode("flow");
    const free = screen.getByRole("radio", { name: "フリーボード" });
    expect(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    ).toBeChecked();
    fireEvent.click(free);
    expect(
      socket.sent
        .map((data) => JSON.parse(data))
        .filter((message) => message.type === "room:board-mode"),
    ).toEqual([expect.objectContaining({ boardMode: "free" })]);
    expect(free).toBeChecked();
    expect(
      screen.queryByRole("spinbutton", { name: /の時間（分）$/ }),
    ).toBeNull();
    // フリーボードには次のステップがないので、進め方の説明（次へ・まって！）も出さない。
    expect(screen.queryByRole("list", { name: "進み方" })).toBeNull();
  });

  function openWithStartPhase(
    boardMode: "flow" | "free",
    startPhase?: 1 | 3,
    extra: Record<string, unknown> = {},
  ) {
    const { socket } = renderStart({ open: false });
    act(() => {
      socket.simulateOpen();
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildLobbyPhase(),
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
        stepMinutes: {},
        skippedSteps: [],
        boardMode,
        boardFeatures: { pen: true },
        noteStyle: "sticky",
        ...(startPhase ? { startPhase } : {}),
        ...extra,
      });
    });
    const sentOf = (type: string) =>
      socket.sent
        .map((data) => JSON.parse(data))
        .filter((message) => message.type === type);
    return { socket, sentOf };
  }

  it("アイデアだけ出すを選ぶとアイデアから始めると送り、全体の流れはアイデアのフェーズだけになる", () => {
    const { sentOf } = openWithStartPhase("flow", 1);
    const ideas = screen.getByRole("radio", { name: "アイデアだけ出す" });
    fireEvent.click(ideas);
    expect(sentOf("room:start-phase")).toEqual([
      expect.objectContaining({ startPhase: 3 }),
    ]);
    expect(sentOf("room:board-mode")).toEqual([]);
    expect(ideas).toBeChecked();
    expect(screen.getByText("1フェーズ・約31分")).toBeVisible();
    expect(
      screen.queryByRole("spinbutton", { name: /^1-1 / }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("spinbutton", { name: /^3-1 / }),
    ).toBeInTheDocument();
  });

  it("アイデアから始める部屋は、アイデアだけ出すを選んだ状態で開き、課題からアイデアまでに戻すと課題からと送る", () => {
    const { sentOf } = openWithStartPhase("flow", 3);
    expect(
      screen.getByRole("radio", { name: "アイデアだけ出す" }),
    ).toBeChecked();
    fireEvent.click(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    );
    expect(sentOf("room:start-phase")).toEqual([
      expect.objectContaining({ startPhase: 1 }),
    ]);
    expect(sentOf("room:flow-steps")).toEqual([]);
    expect(screen.getByText("3フェーズ・約80分")).toBeVisible();
  });

  it("課題からアイデアまでに戻すと、課題からと送った後に、問いのグループ化を持つ並びを送る", () => {
    const { socket, sentOf } = openWithStartPhase("flow", 3, {
      flowSteps: defaultFlowSteps([], 3),
    });
    fireEvent.click(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    );
    const sent = socket.sent.map((data) => JSON.parse(data).type);
    expect(sent.indexOf("room:start-phase")).toBeLessThan(
      sent.indexOf("room:flow-steps"),
    );
    expect(sentOf("room:flow-steps")).toEqual([
      expect.objectContaining({ steps: recommendedFlowSteps(1) }),
    ]);
    expect(screen.getByText("3フェーズ・約84分")).toBeVisible();
  });

  it("問いのグループ化を持つ並びから外したステップは、アイデアだけ出すに変えても戻さず、外したステップとして送る", () => {
    const steps = recommendedFlowSteps(1).filter(
      (step) => step.id !== "3-3" && step.id !== "1-3",
    );
    const { socket, sentOf } = openWithStartPhase("flow", 1, {
      flowSteps: steps,
      skippedSteps: [],
    });
    fireEvent.click(screen.getByRole("radio", { name: "アイデアだけ出す" }));
    // RoomDO は始めるフェーズを受けると、外したステップから並びを作り直すので、その後に外したステップを送る。
    const sent = socket.sent.map((data) => JSON.parse(data).type);
    expect(sent.indexOf("room:start-phase")).toBeLessThan(
      sent.indexOf("room:skipped-steps"),
    );
    expect(sentOf("room:skipped-steps")).toEqual([
      expect.objectContaining({ skippedSteps: ["1-3", "3-3"] }),
    ]);
    expect(sentOf("room:flow-steps")).toEqual([]);
  });

  it("課題のグループ化を外した流れは、課題からアイデアまでに戻しても並びを送らない", () => {
    const { sentOf } = openWithStartPhase("flow", 3, {
      flowSteps: defaultFlowSteps([], 3),
      skippedSteps: ["1-3"],
    });
    fireEvent.click(
      screen.getByRole("radio", { name: "課題からアイデアまで" }),
    );
    expect(sentOf("room:start-phase")).toEqual([
      expect.objectContaining({ startPhase: 1 }),
    ]);
    expect(sentOf("room:flow-steps")).toEqual([]);
  });

  it("フリーボードからアイデアだけ出すに変えると、流れに戻してアイデアから始めると送る", () => {
    const { sentOf } = openWithStartPhase("free", 1);
    fireEvent.click(screen.getByRole("radio", { name: "アイデアだけ出す" }));
    expect(sentOf("room:board-mode")).toEqual([
      expect.objectContaining({ boardMode: "flow" }),
    ]);
    expect(sentOf("room:start-phase")).toEqual([
      expect.objectContaining({ startPhase: 3 }),
    ]);
  });

  it("始めるフェーズを扱えないサーバーでは、アイデアだけ出すを選べない", () => {
    openWithStartPhase("flow");
    expect(
      screen.getByRole("radio", { name: "アイデアだけ出す" }),
    ).toBeDisabled();
    expect(screen.getByRole("radio", { name: "フリーボード" })).toBeEnabled();
  });

  it("フリーボードでは使う道具を選ばせない（ペン・置き場所を選ぶ・枝はいつも使う）", () => {
    openWithBoardMode("free");
    expect(screen.queryByRole("group", { name: "使う道具" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "ペン" })).toBeNull();
    expect(screen.queryByText(/置き場所はアプリが決めます/)).toBeNull();
  });

  it("フリーボードでは付箋の形を選べ、既定の付箋型からふきだし型に変えると送る", () => {
    const socket = openWithBoardMode("free");
    const group = screen.getByRole("group", { name: "付箋の形" });
    const sticky = within(group).getByRole("radio", { name: "付箋" });
    const bubble = within(group).getByRole("radio", { name: "ふきだし" });
    expect(sticky).toBeChecked();
    // 言葉だけでなく、盤面と同じ見た目の見本から選ぶ。
    const stickyOption = sticky.closest("label");
    const bubbleOption = bubble.closest("label");
    if (!stickyOption || !bubbleOption) throw new Error("見本の枠がない");
    expect(
      stickyOption.querySelectorAll('[data-slot="sticky-note"]').length,
    ).toBeGreaterThan(0);
    expect(
      bubbleOption.querySelectorAll(
        '[data-slot="sticky-note"][data-note-style="bubble"]',
      ).length,
    ).toBeGreaterThan(1);
    fireEvent.click(bubble);
    expect(
      socket.sent
        .map((data) => JSON.parse(data))
        .filter((message) => message.type === "room:note-style"),
    ).toEqual([expect.objectContaining({ noteStyle: "bubble" })]);
    expect(bubble).toBeChecked();
  });

  it("進め方を扱えないサーバーでは選べない", () => {
    openWithBoardMode();
    expect(screen.getByRole("radio", { name: "フリーボード" })).toBeDisabled();
  });
});

// 作るときに選んだ進み方は、つないだ後に作った本人のタブが送って決まる。決まる前に既定（本流）の
// 流れを描くと、フリーボードやアイデアだけ出すで作っても、本流の画面が一瞬見える（2026-12-12 オーナーの収録）。
// 途中のコミットも見逃さないよう、DOM に足された文字をすべて控えて調べる。
describe("選んだ進み方が決まる前に、別の進み方の画面を描かない", () => {
  afterEach(() => sessionStorage.clear());

  // 書き換わる前の文字（oldValue）と外された要素の中身も控え、後から消えた表示も数える。
  function recordGuideTexts() {
    const texts: string[] = [];
    const collect = (records: MutationRecord[]) => {
      for (const record of records) {
        if (record.type === "characterData") texts.push(record.oldValue ?? "");
        for (const node of [...record.addedNodes, ...record.removedNodes])
          texts.push(node.textContent ?? "");
      }
    };
    const observer = new MutationObserver(collect);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      characterDataOldValue: true,
    });
    return () => {
      collect(observer.takeRecords());
      texts.push(document.body.textContent ?? "");
      observer.disconnect();
      const joined = texts.join("\n");
      return {
        // 全体の流れの「3フェーズ・約80分」のような合計。描いた流れごとに違う。
        overviews: [...new Set(joined.match(/\dフェーズ・約\d+分/g) ?? [])],
        flowTitle: joined.includes("全体の流れ"),
        howTo: joined.includes("各ステップのやることをやる"),
      };
    };
  }

  function snapshotWith(extra: Record<string, unknown>) {
    return {
      type: "snapshot",
      phaseRevision: 0,
      notes: [],
      members: [],
      phase: buildLobbyPhase(),
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: Date.now(),
      roomName: null,
      stepMinutes: {},
      skippedSteps: [],
      boardMode: "flow",
      startPhase: 1,
      boardFeatures: { pen: true },
      noteStyle: "sticky",
      ideaMapSettings: { axisLabels: null, background: "grid" },
      ...extra,
    };
  }

  function openAfterRecording(extra: Record<string, unknown> = {}) {
    const stop = recordGuideTexts();
    const { socket } = renderStart({ open: false });
    act(() => socket.simulateOpen());
    act(() => socket.simulateServerMessage(snapshotWith(extra)));
    return stop();
  }

  it("フリーボードで作ったら、状態が届く前も届いた直後も、全体の流れと進み方の説明を描かない", () => {
    savePendingRoomRecipe(ROOM_ID, "free-board");
    const seen = openAfterRecording();
    expect(seen).toEqual({ overviews: [], flowTitle: false, howTo: false });
    expect(screen.getByRole("radio", { name: "フリーボード" })).toBeChecked();
  });

  it("マインドマップで作ったら、全体の流れと進み方の説明を描かない", () => {
    savePendingRoomRecipe(ROOM_ID, "mind-map");
    const seen = openAfterRecording();
    expect(seen).toEqual({ overviews: [], flowTitle: false, howTo: false });
    expect(screen.getByRole("radio", { name: "フリーボード" })).toBeChecked();
  });

  it("アイデアだけ出すで作ったら、アイデアのフェーズだけの流れしか描かない", () => {
    savePendingRoomRecipe(ROOM_ID, "ideas-only");
    const seen = openAfterRecording();
    expect(seen.overviews).toEqual(["1フェーズ・約31分"]);
    expect(
      screen.getByRole("radio", { name: "アイデアだけ出す" }),
    ).toBeChecked();
  });

  it.each(["thorough", "balanced", "quick", "express"] as const)(
    "見本（%s）で作ったら、その見本の流れしか描かない",
    (recipe) => {
      savePendingRoomRecipe(ROOM_ID, recipe);
      const seen = openAfterRecording();
      expect(seen.overviews).toHaveLength(1);
      expect(seen.overviews[0]).toBe(
        screen.getByText(/\dフェーズ・約\d+分/).textContent,
      );
    },
  );

  it("自分で組み立てた流れで作ったら、組み立てた流れしか描かない", () => {
    savePendingRoomRecipe(ROOM_ID, {
      kind: "custom",
      setup: { ...DEFAULT_ROOM_SETUP, startPhase: 3, skippedSteps: ["3-3"] },
    });
    const seen = openAfterRecording();
    expect(seen.overviews).toHaveLength(1);
    expect(seen.overviews[0]).toMatch(/^1フェーズ/);
  });

  it("自分で組み立てたフリーボードで作ったら、全体の流れを描かない", () => {
    savePendingRoomRecipe(ROOM_ID, {
      kind: "custom",
      setup: { ...DEFAULT_ROOM_SETUP, boardMode: "free", noteStyle: "bubble" },
    });
    const seen = openAfterRecording();
    expect(seen).toEqual({ overviews: [], flowTitle: false, howTo: false });
  });

  it("招待から入った人・読み込み直した人には、届いた進み方（フリーボード）だけを描く", () => {
    const seen = openAfterRecording({ boardMode: "free" });
    expect(seen).toEqual({ overviews: [], flowTitle: false, howTo: false });
    expect(screen.getByRole("radio", { name: "フリーボード" })).toBeChecked();
  });

  it("招待から入った人・読み込み直した人には、届いた進み方（アイデアだけ出す）だけを描く", () => {
    const seen = openAfterRecording({ startPhase: 3 });
    expect(seen.overviews).toEqual(["1フェーズ・約31分"]);
  });

  it("状態が届くまでは、進み方の見出しだけを出して中身を描かない", () => {
    renderStart({ open: false });
    const guide = screen.getByTestId("lobby-flow-guide");
    expect(guide).toHaveAttribute("aria-busy", "true");
    expect(within(guide).queryAllByRole("radio")).toEqual([]);
    expect(
      within(guide).getByRole("heading", { name: "進み方" }),
    ).toBeVisible();
  });

  it("状態が届いても控えを当てられないサーバーなら、待ち続けず届いた設定を見せる", () => {
    savePendingRoomRecipe(ROOM_ID, "ideas-only");
    // 始めるフェーズを配らない旧サーバー。
    openAfterRecording({ startPhase: undefined });
    expect(screen.getByTestId("lobby-flow-guide")).not.toHaveAttribute(
      "aria-busy",
    );
    expect(takePendingRoomRecipe(ROOM_ID)).toBe("ideas-only");
  });
});

describe("1 人で見るデモの開始待ち", () => {
  const demoSnapshot = {
    type: "snapshot",
    phaseRevision: 0,
    notes: [],
    members: [{ userId: HOST_ID, name: "ゲスト", color: "yellow" }],
    phase: buildLobbyPhase(),
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: Date.now(),
    demo: { theme: "lunch", isFacilitator: true },
  };
  const startCount = (socket: FakeWebSocket) =>
    socket.sent.filter((data) => JSON.parse(data).type === "start_phase")
      .length;
  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it("招待と「スタート」を見せず、デモの準備ができたら 1 回だけ始める", () => {
    savePendingRoomRecipe(ROOM_ID, {
      kind: "demo",
      theme: "lunch",
      solo: true,
    });
    const { socket } = renderStart();
    expect(screen.getByRole("status")).toHaveTextContent("準備しています");
    expect(screen.queryByTestId("room-lobby-view")).toBeNull();
    // デモの印が届くまでは始めない。ふつうの流れで始まってしまうため。
    expect(startCount(socket)).toBe(0);
    act(() => socket.simulateServerMessage(demoSnapshot));
    act(() => socket.simulateServerMessage(demoSnapshot));
    expect(startCount(socket)).toBe(1);
  });

  it("始められないまま時間が過ぎたら、自分で押せる開始待ちに戻す", () => {
    vi.useFakeTimers();
    savePendingRoomRecipe(ROOM_ID, {
      kind: "demo",
      theme: "lunch",
      solo: true,
    });
    const { socket } = renderStart();
    act(() => socket.simulateServerMessage(demoSnapshot));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId("start-phase-button")).toBeEnabled();
  });

  it("展示のデモは、今までどおり開始待ちで人を待つ", () => {
    savePendingRoomRecipe(ROOM_ID, { kind: "demo", theme: "lunch" });
    const { socket } = renderStart();
    act(() => socket.simulateServerMessage(demoSnapshot));
    expect(startCount(socket)).toBe(0);
    expect(screen.getByTestId("start-phase-button")).toBeInTheDocument();
  });
});
