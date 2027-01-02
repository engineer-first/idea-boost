// RoomBoard（コンテナ）の統合テスト。

import type { AiRequestsState } from "@/contracts/ai-requests";
import {
  answeredStitchAiRequestFixture,
  stitchAiRequestFixture,
} from "@/contracts/ai-requests.fixture";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import {
  PRD_CARD_HEIGHT,
  PRD_CARD_MAX_WIDTH,
  PRD_CARD_WIDTH,
  type RoomContinuation,
} from "@/contracts/canvas-continuation";
import { buildRoomContinuation } from "@/contracts/canvas-continuation.fixture";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import type { DemoRoom } from "@/contracts/demo-room";
import type { FlowStepItem } from "@/contracts/flow-steps";
import { graphResponseFixture } from "@/contracts/outcome-graph.fixture";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import type { StitchPromptState } from "@/contracts/stitch-prompt";
import {
  consumeCheckInReturn,
  rememberCheckInReturn,
} from "@/lib/room-client/check-in-return-storage";
// フェイク WebSocket を注入し、「サーバーメッセージ → 画面反映」と
// 「ユーザー操作 → プロトコルメッセージ送信」の両方向の配線を検証する。
// RoomBoardView / NoteCard / notes-reducer 自体の仕様は各ファイルの spec が担う。

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import type { BoardFeatures } from "@/contracts/board-features";
import {
  followThroughResponseFixture,
  withFollowThroughFetch,
} from "@/contracts/outcome-follow-through.fixture";
import {
  peekPendingMindMapCenter,
  savePendingMindMapCenter,
} from "@/lib/room-client/pending-room-recipe";
import {
  discardEarlyRoomSockets,
  openRoomSocketEarly,
} from "@/lib/room-client/room-client";
import { rememberSoloDemoRoom } from "@/lib/room-client/solo-demo";
import { roomWebSocketUrl } from "@/lib/room-client/ws-url";
import { outcomeItemRects } from "../logic/continuation-outcome-layout";
import { continuationStackBounds } from "../logic/continuation-stack";
import { nextPathTags, outcomeRimBounds } from "../logic/outcome-rim";
import * as particleBurst from "../logic/particle-burst";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { PHASE_TRANSITION_MS } from "../logic/use-phase-transition";
import { SOLO_FILL_DELAY_MS } from "../logic/use-solo-demo";
import {
  PHONE_BOARD_QUERY,
  SIDE_PANEL_BOARD_QUERY,
} from "../logic/use-wide-board";
import { mockPhoneWidth } from "../logic/use-wide-board.fixture";

const noteCommitProbe = vi.hoisted(() => ({
  enabled: false,
  onRender: vi.fn(),
}));

vi.mock("@/features/notes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/notes")>();
  const { Profiler } = await import("react");
  return {
    ...actual,
    NoteCard: (props: ComponentProps<typeof actual.NoteCard>) =>
      noteCommitProbe.enabled ? (
        <Profiler id="note-card" onRender={noteCommitProbe.onRender}>
          <actual.NoteCard {...props} />
        </Profiler>
      ) : (
        <actual.NoteCard {...props} />
      ),
  };
});

const reactTransitionProbe = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    startTransition: (scope: () => void) => {
      reactTransitionProbe.start(scope);
      actual.startTransition(scope);
    },
  };
});

// useRouter の戻り値は毎レンダー同じ参照にする（effect の再実行ループ防止）。
const navigationMocks = vi.hoisted(() => {
  const replace = vi.fn();
  return { replace, router: { replace } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => navigationMocks.router,
}));

const notifyMocks = vi.hoisted(() => ({
  roomDisbanded: vi.fn(),
  advanceNoticeHeld: vi.fn(),
  advanceNoticeWithdrawn: vi.fn(),
  advanceNoticeUnmet: vi.fn(),
  notesDeleted: vi.fn(),
  dismissNotesDeleted: vi.fn(),
}));

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

// jsdom は画像を読めないので、縮めた後の形だけを返す。
vi.mock("../logic/board-image-shrink", () => ({
  shrinkBoardImage: vi.fn(async (blob: Blob) => ({
    blob,
    width: 780,
    height: 1560,
  })),
}));
vi.mock("../logic/room-notify", () => ({
  roomNotify: {
    roomDisbanded: notifyMocks.roomDisbanded,
    roomDisbandedBySelf: vi.fn(),
    advanceNoticeHeld: notifyMocks.advanceNoticeHeld,
    advanceNoticeWithdrawn: notifyMocks.advanceNoticeWithdrawn,
    advanceNoticeUnmet: notifyMocks.advanceNoticeUnmet,
    notesDeleted: notifyMocks.notesDeleted,
    dismissNotesDeleted: notifyMocks.dismissNotesDeleted,
  },
}));

import type { ReactNode } from "react";
import { NOTE_WIDTH } from "@/contracts/board";
import type { PersistentGroup } from "@/contracts/grouping";
import {
  isGroupingStep,
  PHASE_STEP_COUNTS,
  type RoomPhase,
} from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type {
  Carryover,
  Decision,
  PhaseProgress,
  ProtocolNote,
  SharingState,
  TimerState,
} from "@/contracts/room-protocol";
import {
  buildCarryover,
  buildGroup,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { roomWritingStorageKey } from "@/lib/room-client/room-writing-storage";
import { MIND_MAP_GAP_X } from "../logic/mind-map-layout";
import { OutcomeExportActions } from "../molecules/outcome-export-actions";
import { RoomBoard } from "./room-board";

const ROOM_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const NOTE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TARGET_NOTE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const STICKER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const THIRD_PRIVATE_NOTE_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const NEW_PRIVATE_NOTE_ID = "11111111-2222-4222-8222-111111111111";
const sharingOrder = [
  { userId: USER_ID, name: "ホスト", color: "yellow" as const },
  { userId: OTHER_USER_ID, name: "参加者", color: "green" as const },
];
const nativeElementFromPoint = document.elementFromPoint;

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
    const message = JSON.parse(data) as {
      type?: string;
      dragId?: string;
    };
    if (message.type === "note:drag:start" && message.dragId) {
      this.simulateServerMessage({
        type: "note:drag:result",
        dragId: message.dragId,
        accepted: true,
      });
    }
  }

  close(): void {
    this.readyState = 3;
  }

  simulateOpen(): void {
    this.readyState = 1;
    this.emit("open", {});
  }

  simulateUnexpectedClose(): void {
    this.readyState = 3;
    this.emit("close", {});
  }

  simulateLeftRoomClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4000, reason: "left the room" });
  }

  simulateAuthRequiredClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4002, reason: "authentication required" });
  }

  simulateDisbandedClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4001, reason: "room disbanded" });
  }

  simulateServerMessage(message: unknown): void {
    this.emit("message", { data: JSON.stringify(message) });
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

function expectSent(socket: FakeWebSocket, expected: object): void {
  expect(socket.sent.map((payload) => JSON.parse(payload))).toContainEqual(
    expect.objectContaining(expected),
  );
}

// 完了した瞬間のカードを飛ばし、見終えて成果へ進む。
async function finishDecidedCard(): Promise<void> {
  const show = await screen.findByRole("dialog", { name: "アイデアの完成" });
  // 見ている間は盤面を残し、成果へ移らない。
  expect(screen.getByTestId("room-board-view-root")).toBeInTheDocument();
  expect(navigationMocks.replace).not.toHaveBeenCalled();
  const skip = within(show).queryByRole("button", { name: "スキップ" });
  if (skip) fireEvent.click(skip);
  fireEvent.click(within(show).getByRole("button", { name: "次へ" }));
}

function advancePhase(): void {
  fireEvent.click(screen.getByRole("button", { name: "次のステップへ" }));
}

function protocolNote(overrides?: Partial<ProtocolNote>): ProtocolNote {
  return {
    id: NOTE_ID,
    authorId: USER_ID,
    content: "最初の付箋",
    contentRevision: 0,
    visibility: "shared",
    excluded: false,
    color: "yellow",
    x: 100,
    y: 100,
    createdAt: "2026-07-07T00:00:00.000Z",
    updatedAt: "2026-07-07T00:00:00.000Z",
    dotVotes: {
      subjective: { count: 0, votedByMe: false, ownCount: 0 },
      objective: { count: 0, votedByMe: false, ownCount: 0 },
    },
    ...overrides,

    fontSize: overrides?.fontSize ?? 14,
    stackOrder: overrides?.stackOrder ?? 0,
    dotVoteStickers: overrides?.dotVoteStickers ?? [],
  };
}

function renderBoard(
  options: {
    open?: boolean;
    sessionKind?: "guest" | "account";
    signOutAction?: () => Promise<void>;
    aiFeatures?: boolean;
    outcomeHistory?: ReactNode;
    outcomeOpening?: ReactNode;
    initialPhase?: RoomPhase;
  } = {},
) {
  FakeWebSocket.instances = [];
  localStorage.setItem(stepGuideSeenStorageKey(USER_ID, "1-1"), "seen");
  for (const step of ["1-2", "1-3", "1-4", "1-5", "2-1", "3-1", "3-3"])
    localStorage.setItem(stepGuideSeenStorageKey(USER_ID, step), "seen");
  const factory = (url: string) =>
    new FakeWebSocket(url) as unknown as WebSocket;
  const view = render(
    <RoomBoard
      roomId={ROOM_ID}
      inviteCode="AB12CD"
      inviteUrl="https://idea-flow.example/invite/AB12CD"
      currentUserId={USER_ID}
      initialMembers={[]}
      initialPhase={options.initialPhase ?? buildPhaseStep(1)}
      webSocketFactory={factory}
      sessionKind={options.sessionKind}
      signOutAction={options.signOutAction}
      aiFeatures={options.aiFeatures}
      outcomeHistory={options.outcomeHistory}
      outcomeOpening={options.outcomeOpening}
    />,
  );
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error("WebSocket が生成されていない");
  if (options.open !== false) {
    act(() => socket.simulateOpen());
  }
  return { view, socket };
}

function connectWithSnapshot(
  notes: ProtocolNote[] = [],
  options?: {
    phase?: RoomPhase;
    timer?: TimerState;
    carryovers?: Carryover[];
    groups?: PersistentGroup[];
    decision?: Decision | null;
    outcomePublished?: boolean;
    ideaMapSizeLevel?: number;
    ideaMapSizeInitialized?: boolean;
    ideaMapDragging?: boolean;
    moveProtocolVersion?: 1 | null;
    noteCreateProtocolVersion?: 1 | null;
    shareProtocolVersion?: 1;
    sharing?: SharingState | null;
    members?: Array<{ userId: string; name: string; color: "yellow" | "blue" }>;
    progress?: PhaseProgress;
    aiFeatures?: boolean;
    boardMode?: "flow" | "free";
    boardFeatures?: BoardFeatures;
    skippedSteps?: SkippedSteps;
    roomName?: string | null;
    continuation?: RoomContinuation;
    stitchPrompt?: StitchPromptState;
    outcomeBreakSeen?: boolean;
    outcomeHistory?: ReactNode;
    outcomeOpening?: ReactNode;
    initialPhase?: RoomPhase;
    prdCard?: { x: number; y: number };
    prdCardWidth?: number;
    aiRequests?: AiRequestsState;
    flowSteps?: FlowStepItem[];
    demo?: DemoRoom;
  },
  beforeSnapshot?: () => void,
) {
  const { view, socket } = renderBoard({
    aiFeatures: options?.aiFeatures,
    outcomeHistory: options?.outcomeHistory,
    outcomeOpening: options?.outcomeOpening,
    initialPhase: options?.initialPhase,
  });

  // snapshotを受け取る前に、テスト用のDOM状態を設定する。
  beforeSnapshot?.();

  act(() =>
    socket.simulateServerMessage({
      type: "snapshot",
      // RoomDO は常に移動プロトコル v1 を返す。
      moveProtocolVersion:
        options?.moveProtocolVersion === null ? undefined : 1,
      noteCreateProtocolVersion:
        options?.noteCreateProtocolVersion === null ? undefined : 1,
      shareProtocolVersion: options?.shareProtocolVersion,
      phaseRevision: 0,
      notes,
      members: options?.members ?? [],
      phase: options?.phase ?? buildPhaseStep(1),
      ...(options?.boardMode ? { boardMode: options.boardMode } : {}),
      ...(options?.skippedSteps ? { skippedSteps: options.skippedSteps } : {}),
      ...(options?.flowSteps ? { flowSteps: options.flowSteps } : {}),
      ...(options?.demo ? { demo: options.demo } : {}),
      ...(options?.continuation ? { continuation: options.continuation } : {}),
      ...(options?.stitchPrompt ? { stitchPrompt: options.stitchPrompt } : {}),
      ...(options?.outcomeBreakSeen === undefined
        ? {}
        : { outcomeBreakSeen: options.outcomeBreakSeen }),
      ...(options?.prdCard ? { prdCard: options.prdCard } : {}),
      ...(options?.prdCardWidth !== undefined
        ? { prdCardWidth: options.prdCardWidth }
        : {}),
      ...(options?.aiRequests ? { aiRequests: options.aiRequests } : {}),
      ...(options?.roomName !== undefined
        ? { roomName: options.roomName }
        : {}),
      sharing:
        options?.sharing !== undefined
          ? options.sharing
          : options?.phase?.kind === "step" && options.phase.step === 2
            ? buildSharingState({
                order: sharingOrder,
                status: "active",
                currentIndex: 0,
                durationMs: 360000,
              })
            : null,

      decision: options?.decision ?? null,
      outcomePublished: options?.outcomePublished ?? false,
      carryovers: options?.carryovers ?? [],
      completedVoterIds: [],
      progress: options?.progress,
      groups: options?.groups,
      timer: options?.timer ?? {
        status: "running",
        endsAt: Date.now() + 60_000,
        durationMs: 60_000,
      },
      serverNow: Date.now(),
      ideaMapSizeLevel: options?.ideaMapSizeLevel,
      ideaMapSizeInitialized: options?.ideaMapSizeInitialized,
      ideaMapDragging: options?.ideaMapDragging,
      boardFeatures:
        options?.boardFeatures ??
        (options?.phase?.kind === "free" ? { pen: true } : undefined),
    }),
  );

  return { view, socket };
}

function openPrivateNotesToolbar() {
  const toolbar = screen.getByTestId("private-notes-toolbar");
  const openButton = within(toolbar).queryByRole("button", {
    name: "マイ付箋を開く",
  });
  if (openButton) fireEvent.click(openButton);
  return toolbar;
}

// jsdomにないResizeObserverをテスト用に用意する。
function stubResizeObserver() {
  const observers: Array<{
    target: Element | null;
    disconnected: boolean;
    notify: () => void;
  }> = [];

  class TestResizeObserver {
    target: Element | null = null;
    disconnected = false;

    constructor(private readonly callback: ResizeObserverCallback) {
      observers.push(this);
    }

    observe(target: Element): void {
      this.target = target;
    }

    unobserve(_target: Element): void {}

    disconnect(): void {
      this.disconnected = true;
    }

    notify(): void {
      this.callback([], this as unknown as ResizeObserver);
    }
  }

  vi.stubGlobal("ResizeObserver", TestResizeObserver);

  const activeOn = (target: Element) =>
    observers.filter(
      (observer) => observer.target === target && !observer.disconnected,
    );

  return {
    activeOn,
    notifyAll: (target: Element) => {
      for (const observer of activeOn(target)) observer.notify();
    },
  };
}

function sentViewUpdates(socket: FakeWebSocket) {
  return socket.sent
    .map((raw) => JSON.parse(raw))
    .filter((message) => message.type === "view:update");
}

const presenterFollowMembers = [
  { userId: USER_ID, name: "ホスト", color: "yellow" as const },
  { userId: OTHER_USER_ID, name: "参加者", color: "blue" as const },
];

it("発表ごとの投資：投資つきの発表が始まると投票モードを抜け、開いた案に盤面の下から $1 ずつ入れる。その間は投票を始められない", () => {
  const { view, socket } = connectWithSnapshot([protocolNote()], {
    phase: { kind: "free" },
    boardMode: "free",
    timer: { status: "idle" },
    members: presenterFollowMembers,
  });
  const session = () =>
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
  session();
  fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
  expect(screen.getByTestId("vote-palette-hud")).toBeInTheDocument();
  const presentation = {
    id: "55555555-5555-4555-8555-555555555555",
    revision: "66666666-6666-4666-8666-666666666666",
    status: "active" as const,
    order: [
      { userId: OTHER_USER_ID, name: "参加者" },
      { userId: USER_ID, name: "ホスト" },
    ],
    currentIndex: 0,
    results: [] as Array<"done" | "passed">,
    invest: {
      budget: 20 as const,
      openIndex: null as number | null,
      closed: false,
    },
  };
  try {
    // ほかの人が投資つきの発表を始めたら、投票モードを抜ける。
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation,
      }),
    );
    expect(screen.queryByTestId("vote-palette-hud")).toBeNull();
    expect(screen.queryByTestId("free-investment-stepper")).toBeNull();
    // 1 人目が終えると、その案への投資が開き、盤面の下に額の欄が出る。
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation: {
          ...presentation,
          revision: "77777777-7777-4777-8777-777777777777",
          currentIndex: 1,
          results: ["done"],
          invest: { budget: 20, openIndex: 0, closed: false },
        },
      }),
    );
    const stepper = screen.getByRole("group", { name: "参加者の案に投資" });
    fireEvent.click(within(stepper).getByRole("button", { name: "$1 増やす" }));
    fireEvent.click(within(stepper).getByRole("button", { name: "$1 増やす" }));
    expect(stepper).toHaveTextContent("$2");
    expect(stepper).toHaveTextContent("残り $18");
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "free-investment:set")
        .map((message) => message.amount),
    ).toEqual([1, 2]);
    // 投資の間は、投票を始められない。
    session();
    expect(screen.getByRole("button", { name: "投票を始める" })).toBeDisabled();
  } finally {
    view.unmount();
  }
});

it("発表ごとの投資の結果：締め切ると順番の行と発表者が貼った画面に合計が出て、発表を閉じた後も右上から見返せる", () => {
  const { view, socket } = connectWithSnapshot([], {
    phase: { kind: "free" },
    boardMode: "free",
    members: presenterFollowMembers,
  });
  // 画面の札は作った人を持たない。結びつけはサーバーが結果の imageIds で渡す。
  const image = buildBoardImage();
  const presentationId = "55555555-5555-4555-8555-555555555555";
  const result = {
    presentationId,
    budget: 20 as const,
    closedAt: 1,
    totals: [
      {
        turnIndex: 0,
        presenterUserId: OTHER_USER_ID,
        name: "参加者",
        amount: 12,
        imageIds: [image.id],
      },
    ],
  };
  try {
    act(() => socket.simulateServerMessage({ type: "image:added", image }));
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation: {
          id: presentationId,
          revision: "66666666-6666-4666-8666-666666666666",
          status: "finished",
          order: [
            { userId: OTHER_USER_ID, name: "参加者" },
            { userId: USER_ID, name: "ホスト" },
          ],
          currentIndex: null,
          results: ["done", "done"],
          invest: { budget: 20, openIndex: null, closed: true },
        },
      }),
    );
    act(() =>
      socket.simulateServerMessage({ type: "free-investment:result", result }),
    );
    expect(
      screen.getByRole("button", { name: "画面 1、投資の合計 $12" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("free-presentation-trigger"));
    expect(
      within(screen.getByRole("dialog", { name: "発表の順番" })).getByLabelText(
        "参加者の案の合計 $12",
      ),
    ).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });

    // 発表を閉じても、結果は右上から見返せる。
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation: null,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "投資の結果" }));
    const dialog = screen.getByRole("dialog", { name: "投資の結果" });
    expect(dialog).toHaveTextContent("$12");
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    // 閉じても、次の発表を始めるまで右上から見返せ、画面の合計も残る。
    expect(screen.queryByRole("dialog", { name: "投資の結果" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "投資の結果" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "画面 1、投資の合計 $12" }),
    ).toBeInTheDocument();
  } finally {
    view.unmount();
  }
});

it("フリーボードで画面を引きずって離すと、届く前も離した位置に描き、元の位置へ戻さず作り直さない（離した直後のちらつき）", () => {
  const { view, socket } = connectWithSnapshot([], {
    phase: { kind: "free" },
    boardMode: "free",
  });
  const image = buildBoardImage({ x: 100, y: 100, width: 200, height: 100 });
  try {
    act(() => socket.simulateServerMessage({ type: "image:added", image }));
    const card = screen.getByRole("button", { name: "画面 1" });
    const frame = card.parentElement as HTMLElement;
    expect(frame.style.left).toBe("100px");
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 40, clientY: 20 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 40, clientY: 20 });
    const sent = socket.sent
      .map((raw) => JSON.parse(raw) as { type: string; placements?: unknown })
      .filter((message) => message.type === "image:place");
    expect(sent).toHaveLength(1);
    const placement = (
      sent[0]?.placements as { x: number; y: number }[] | undefined
    )?.[0];
    expect(placement).toBeDefined();
    // 届く前から、離した位置に描く。
    const after = screen.getByRole("button", { name: "画面 1" });
    expect(after).toBe(card);
    expect(frame.style.left).toBe(`${placement?.x}px`);
    expect(frame.style.top).toBe(`${placement?.y}px`);
    expect(frame.style.left).not.toBe("100px");
    // 届いても同じ位置・同じ要素のまま。
    act(() =>
      socket.simulateServerMessage({
        type: "image:placed",
        placements: [
          {
            imageId: image.id,
            x: placement?.x ?? 0,
            y: placement?.y ?? 0,
            width: 200,
            height: 100,
          },
        ],
      }),
    );
    expect(screen.getByRole("button", { name: "画面 1" })).toBe(card);
    expect(frame.style.left).toBe(`${placement?.x}px`);
  } finally {
    view.unmount();
  }
});

it("フリーボードの発表は、聞く人が最初からフォローし、外すと番が替わっても外れたまま、始め直すとまたフォローする", () => {
  const THIRD = "33333333-3333-4333-8333-333333333333";
  const members = [
    ...presenterFollowMembers,
    { userId: THIRD, name: "三人目", color: "blue" as const },
  ];
  const { view, socket } = connectWithSnapshot([], {
    phase: { kind: "free" },
    boardMode: "free",
    members,
  });
  const order = [
    { userId: OTHER_USER_ID, name: "参加者" },
    { userId: THIRD, name: "三人目" },
    { userId: USER_ID, name: "ホスト" },
  ];
  const presentation = {
    id: "55555555-5555-4555-8555-555555555555",
    revision: "66666666-6666-4666-8666-666666666666",
    status: "active" as const,
    order,
    currentIndex: 0,
    results: [] as Array<"done" | "passed">,
  };
  const receive = (next: typeof presentation) =>
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation: next,
      }),
    );
  try {
    expect(screen.queryByRole("button", { name: "フォローを外す" })).toBeNull();
    receive(presentation);
    // 発表者の視点が届くと、外した後に「発表者をフォロー」で戻れる。
    act(() =>
      socket.simulateServerMessage({
        type: "view:updated",
        userId: OTHER_USER_ID,
        view: {
          coordinateSpace: "canvas",
          centerX: 400,
          centerY: 300,
          zoom: 1,
        },
      }),
    );
    expect(screen.getByText("参加者さんをフォロー中")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "フォローを外す" }));
    expect(
      screen.getByRole("button", { name: "発表者をフォロー" }),
    ).toBeInTheDocument();

    // 同じ発表で番が替わっても、自分で外したフォローは外れたまま。
    receive({
      ...presentation,
      revision: crypto.randomUUID(),
      currentIndex: 1,
      results: ["done"],
    });
    act(() =>
      socket.simulateServerMessage({
        type: "view:updated",
        userId: THIRD,
        view: {
          coordinateSpace: "canvas",
          centerX: 200,
          centerY: 100,
          zoom: 1,
        },
      }),
    );
    expect(screen.queryByText("三人目さんをフォロー中")).toBeNull();
    expect(
      screen.getByRole("button", { name: "発表者をフォロー" }),
    ).toBeInTheDocument();

    // 始め直した発表では、またはじめからフォローする。
    receive({
      ...presentation,
      id: crypto.randomUUID(),
      revision: crypto.randomUUID(),
    });
    expect(screen.getByText("参加者さんをフォロー中")).toBeInTheDocument();
  } finally {
    view.unmount();
  }
});

it("発表者の表示領域サイズが未確定ならResizeObserverで確定後に視点を送信する", async () => {
  const resize = stubResizeObserver();

  const { view, socket } = connectWithSnapshot(
    [],
    { phase: buildPhaseStep(2, 1), members: presenterFollowMembers },
    () => {
      // レイアウト前の状態を再現する。
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, 0, 0);
    },
  );

  try {
    const viewport = screen.getByTestId("board-scroller");

    // 表示領域のサイズが0なので、ResizeObserverが登録されるのを待つ。
    await waitFor(() => {
      expect(resize.activeOn(viewport).length).toBeGreaterThan(0);
    });

    // サイズが未確定の間は、発表者ビューを送信しない。
    expect(sentViewUpdates(socket)).toHaveLength(0);

    // レイアウトが確定した状態に変更し、ResizeObserverの通知を発火する。
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    act(() => resize.notifyAll(viewport));

    // 表示領域の確定後にview:updateが送られる。
    await waitFor(() => {
      expect(sentViewUpdates(socket)).toHaveLength(1);
    });
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it("フリーボードで発表しているとき、だれかが入り直したら、動かさなくても視点を送り直す", async () => {
  stubResizeObserver();
  const { view, socket } = connectWithSnapshot(
    [],
    {
      phase: { kind: "free" },
      boardMode: "free",
      members: presenterFollowMembers,
    },
    () => {
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, 1180, 820);
    },
  );
  const progress = (connectedUserIds: string[], progressRevision: number) =>
    act(() =>
      socket.simulateServerMessage({
        type: "phase:progress",
        progress: {
          phaseRevision: 0,
          progressRevision,
          connectedUserIds,
          readyUserIds: connectedUserIds,
          notReadyUserIds: [],
          canAdvance: true,
          allReady: true,
        },
      }),
    );
  try {
    progress([USER_ID, OTHER_USER_ID], 1);
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation: {
          id: "55555555-5555-4555-8555-555555555555",
          revision: "66666666-6666-4666-8666-666666666666",
          status: "active",
          order: presenterFollowMembers.map(({ userId, name }) => ({
            userId,
            name,
          })),
          currentIndex: 0,
          results: [],
        },
      }),
    );
    await waitFor(() => {
      expect(sentViewUpdates(socket)).toHaveLength(1);
    });
    // 聞く人が入り直すと、つながっている人が一度減って戻る。
    progress([USER_ID], 2);
    progress([USER_ID, OTHER_USER_ID], 3);
    await waitFor(() => {
      expect(sentViewUpdates(socket).length).toBeGreaterThan(1);
    });
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it("発表者の表示領域の大きさが変わったら、スクロールしなくても視点を送り直す", async () => {
  const resize = stubResizeObserver();

  const { view, socket } = connectWithSnapshot(
    [],
    { phase: buildPhaseStep(2, 1), members: presenterFollowMembers },
    () => {
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, 1180, 820);
    },
  );

  try {
    const viewport = screen.getByTestId("board-scroller");

    await waitFor(() => {
      expect(sentViewUpdates(socket)).toHaveLength(1);
    });
    const [first] = sentViewUpdates(socket);

    // 大きさが変わらない通知では、同じ視点を送り直さない。
    act(() => resize.notifyAll(viewport));
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(sentViewUpdates(socket)).toHaveLength(1);

    // iPad を縦に回したように、表示領域の大きさを変える。
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 820, 1180);
    act(() => resize.notifyAll(viewport));

    await waitFor(() => {
      expect(sentViewUpdates(socket)).toHaveLength(2);
    });
    const second = sentViewUpdates(socket)[1];
    expect(second.view).not.toEqual(first.view);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it("発表者がホイールで動かしている途中も、止まるのを待たずに視点を送る", async () => {
  stubResizeObserver();

  const { view, socket } = connectWithSnapshot(
    [],
    { phase: buildPhaseStep(2, 1), members: presenterFollowMembers },
    () => {
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, 1180, 820);
    },
  );

  try {
    const viewport = screen.getByTestId("board-scroller");
    await waitFor(() => {
      expect(sentViewUpdates(socket)).toHaveLength(1);
    });
    const [first] = sentViewUpdates(socket);

    act(() => {
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          deltaX: 120,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    // 送る間隔の間引きを待って、動かした後の視点が届く。
    await waitFor(() => {
      expect(sentViewUpdates(socket).at(-1)?.view).not.toEqual(first.view);
    });
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

describe("発表と付箋の検索", () => {
  const farNote = protocolNote({
    content: "遠くの席",
    visibility: "shared",
    x: 5000,
    y: 4000,
  });
  const transform = () => screen.getByTestId("board-canvas").style.transform;
  const pause = () => new Promise((resolve) => setTimeout(resolve, 150));

  function connect(
    options: NonNullable<Parameters<typeof connectWithSnapshot>[1]>,
  ) {
    stubResizeObserver();
    // 滑らかに動かす途中を待たず、着いた所を見る（「視差効果を減らす」と同じ動き）。
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    return connectWithSnapshot(
      [farNote],
      { members: presenterFollowMembers, ...options },
      () => {
        const viewport = screen.getByTestId("board-scroller");
        viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1180, 820);
        Object.defineProperty(viewport, "clientWidth", { value: 1180 });
        Object.defineProperty(viewport, "clientHeight", { value: 820 });
      },
    );
  }

  async function searchAndClose() {
    const home = transform();
    fireEvent.click(screen.getByRole("button", { name: "付箋を探す" }));
    fireEvent.change(screen.getByRole("textbox", { name: "付箋を探す" }), {
      target: { value: "席" },
    });
    expect(await screen.findByText("1/1")).toBeInTheDocument();
    await waitFor(() => expect(transform()).not.toBe(home));
    fireEvent.click(screen.getByRole("button", { name: "検索を閉じる" }));
    return home;
  }

  afterEach(() => vi.unstubAllGlobals());

  it("発表者が探して動いた視点は、元の場所へ戻るまで聞く人へ送らない", async () => {
    const { view, socket } = connect({ phase: buildPhaseStep(2, 1) });
    await waitFor(() => {
      expect(sentViewUpdates(socket).length).toBeGreaterThan(0);
    });
    await pause();
    const sent = sentViewUpdates(socket).length;
    const home = await searchAndClose();
    await pause();
    expect(sentViewUpdates(socket)).toHaveLength(sent);

    fireEvent.click(screen.getByRole("button", { name: "元の場所" }));
    await waitFor(() => expect(transform()).toBe(home));
    await waitFor(() =>
      expect(sentViewUpdates(socket).length).toBeGreaterThan(sent),
    );
    expect(sentViewUpdates(socket).at(-1)?.view).toEqual(
      sentViewUpdates(socket)[sent - 1].view,
    );
    view.unmount();
  });

  it.each([
    ["意味の近い付箋を頼む", true],
    ["AI を使わない環境では頼まない", false],
  ])("言葉で当たらないとき、%s", async (_, aiFeatures) => {
    const { view, socket } = connect({
      phase: buildPhaseStep(2, 1),
      aiFeatures,
    });
    fireEvent.click(screen.getByRole("button", { name: "付箋を探す" }));
    fireEvent.change(screen.getByRole("textbox", { name: "付箋を探す" }), {
      target: { value: "椅子" },
    });
    const asked = () =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:search-near");
    if (aiFeatures) {
      await waitFor(() => expect(asked()).toHaveLength(1));
      expect(asked()[0].query).toBe("椅子");
      expect(screen.getByTestId("note-search-seeking")).toBeInTheDocument();
      act(() =>
        socket.simulateServerMessage({
          type: "note:search-near:result",
          requestId: asked()[0].requestId,
          noteIds: [farNote.id],
        }),
      );
      expect(await screen.findByText("近い付箋")).toBeInTheDocument();
      expect(screen.getByText("1/1")).toBeInTheDocument();
    } else {
      expect(await screen.findByText("なし")).toBeInTheDocument();
      await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
      expect(asked()).toEqual([]);
    }
    view.unmount();
  });

  it("探したまま書くステップへ進んでも、次の自分の発表では視点を送る", async () => {
    const { view, socket } = connect({ phase: buildPhaseStep(4, 1) });
    await searchAndClose();
    const advance = (step: number, phase: 1 | 2, phaseRevision: number) =>
      act(() =>
        socket.simulateServerMessage({
          type: "phase:updated",
          phase: buildPhaseStep(step, phase),
          phaseRevision,
          decision: null,
        }),
      );
    advance(1, 2, 1);
    advance(2, 2, 2);
    act(() =>
      socket.simulateServerMessage({
        type: "sharing:updated",
        sharing: buildSharingState({
          order: sharingOrder,
          status: "active",
          currentIndex: 0,
          results: [],
        }),
        timer: {
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        },
        serverNow: Date.now(),
      }),
    );
    await waitFor(() => {
      expect(sentViewUpdates(socket).length).toBeGreaterThan(0);
    });
    view.unmount();
  });

  it("番が来る前に探して残した「元の場所」は、自分の発表の視点を止めない", async () => {
    const { view, socket } = connect({
      phase: { kind: "free" },
      boardMode: "free",
    });
    await searchAndClose();
    act(() =>
      socket.simulateServerMessage({
        type: "free-presentation:updated",
        presentation: {
          id: "55555555-5555-4555-8555-555555555555",
          revision: "66666666-6666-4666-8666-666666666666",
          status: "active",
          order: presenterFollowMembers.map(({ userId, name }) => ({
            userId,
            name,
          })),
          currentIndex: 0,
          results: [],
        },
      }),
    );
    await waitFor(() => {
      expect(sentViewUpdates(socket).length).toBeGreaterThan(0);
    });
    view.unmount();
  });
});

it("発表者でない人の表示領域の大きさが変わっても、視点を送らない", async () => {
  const resize = stubResizeObserver();

  const { view, socket } = connectWithSnapshot(
    [],
    {
      phase: buildPhaseStep(2, 1),
      members: presenterFollowMembers,
      sharing: buildSharingState({
        order: sharingOrder,
        status: "active",
        currentIndex: 1,
        durationMs: 360000,
      }),
    },
    () => {
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, 1280, 800);
    },
  );

  try {
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 360, 740);
    act(() => resize.notifyAll(viewport));
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(sentViewUpdates(socket)).toHaveLength(0);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it.each([1, 2, 3] as const)(
  "%i-2のツールバーからいいねを送信し、配信を画面に表示する",
  (phase) => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(2, phase),
    });
    const toolbar = screen.getByTestId("canvas-zoom-controls");
    fireEvent.click(
      within(toolbar).getByRole("button", { name: "リアクション" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "いいねを送る" }));
    expectSent(socket, {
      type: "reaction:send",
      kind: "like",
      phaseRevision: 0,
    });
    expect(
      screen.queryByRole("img", { name: "いいね" }),
    ).not.toBeInTheDocument();

    act(() =>
      socket.simulateServerMessage({
        type: "reaction:received",
        id: STICKER_ID,
        kind: "like",
        phaseRevision: 0,
      }),
    );
    expect(screen.getByRole("img", { name: "いいね" })).toBeVisible();
  },
);

it.each([
  [1, "like", "いいね", "いいねを送る"],
  [1, "question", "どうして？", "どうして？のリアクションを送る"],
  [3, "like", "いいね", "いいねを送る"],
  [3, "question", "どうして？", "どうして？のリアクションを送る"],
] as const)(
  "%i-2で%sの受信・送信待機・消去では付箋の描画をやり直さない",
  (phase, kind, label, sendLabel) => {
    vi.useFakeTimers();
    noteCommitProbe.enabled = true;
    try {
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(2, phase),
      });
      // 実際の受信と同じく時刻を進め、同値のstate更新による見逃しを避ける。
      act(() => vi.advanceTimersByTime(1));
      noteCommitProbe.onRender.mockClear();
      act(() =>
        socket.simulateServerMessage({
          type: "reaction:received",
          id: STICKER_ID,
          kind,
          phaseRevision: 0,
        }),
      );
      expect(screen.getByRole("img", { name: label })).toBeVisible();
      expect(noteCommitProbe.onRender).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "リアクション" }));
      const choice = screen.getByRole("button", { name: sendLabel });
      fireEvent.click(choice);
      expectSent(socket, { type: "reaction:send", kind, phaseRevision: 0 });
      expect(choice).toHaveAttribute("aria-disabled", "false");
      expect(noteCommitProbe.onRender).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(400));
      expect(choice).toHaveAttribute("aria-disabled", "false");
      expect(noteCommitProbe.onRender).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(2_600));
      expect(
        screen.queryByRole("img", { name: label }),
      ).not.toBeInTheDocument();
      expect(noteCommitProbe.onRender).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue("最初の付箋")).toBeInTheDocument();
    } finally {
      noteCommitProbe.enabled = false;
      vi.useRealTimers();
    }
  },
);

function getPrivateNoteComposer() {
  return screen.getByRole("textbox", { name: "付箋を書く" });
}

function submitPrivateNote(content: string) {
  const composer = getPrivateNoteComposer();
  composer.focus();
  fireEvent.change(composer, { target: { value: content } });
  fireEvent.keyDown(composer, { key: "Enter" });
  return composer;
}

/** 続きの盤面の課題と問いの札を、アイデアの後ろに集めているか。 */
function trailGathered(): string | undefined {
  return document.querySelector<HTMLElement>("[data-trail-gathered]")?.dataset
    .trailGathered;
}

describe("問いの投票中の付箋移動", () => {
  it("ホスト権限%jでシールの貼付・付替・取消から付箋移動まで同じポインターで続けられる", () => {
    const source = protocolNote();
    const target = protocolNote({
      id: TARGET_NOTE_ID,
      content: "付け替え先",
      x: 400,
    });
    const { socket } = connectWithSnapshot([source, target], {
      phase: buildPhaseStep(3, 2),

      moveProtocolVersion: 1,
    });
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const cards = screen.getAllByTestId("note-card");
    cards[0].getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    cards[1].getBoundingClientRect = () => new DOMRect(400, 100, 200, 150);
    const palette = within(screen.getByTestId("vote-palette-hud")).getByRole(
      "region",
      { name: "投票パレット" },
    );
    const selectTool = within(
      screen.getByTestId("canvas-zoom-controls"),
    ).getByRole("button", { name: "選択ツール" });
    let dropTarget: HTMLElement = cards[0];
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => dropTarget,
    });
    function drag(owner: HTMLElement, clientX: number, clientY: number): void {
      fireEvent.pointerDown(owner, {
        pointerId: 1,
        button: 0,
        buttons: 1,
        clientX: 120,
        clientY: 120,
      });
      fireEvent.pointerMove(owner, {
        pointerId: 1,
        buttons: 1,
        clientX,
        clientY,
      });
      fireEvent.pointerUp(owner, { pointerId: 1, clientX, clientY });
    }
    function latest(type: string) {
      return socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === type)
        .at(-1);
    }
    drag(
      within(palette).getByRole("button", {
        name: "客観 いいねシール 残り3票",
      }),
      150,
      175,
    );
    const add = latest("note:vote-sticker:add");
    expect(add).toMatchObject({ noteId: NOTE_ID, kind: "objective" });
    const sticker = {
      id: add.stickerId,
      kind: "objective" as const,
      x: 0.25,
      y: 0.5,
    };
    const votedSource = {
      ...source,
      dotVoteStickers: [sticker],
      dotVotes: {
        ...source.dotVotes,
        objective: { ownCount: 1, votedByMe: true },
      },
    };
    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        operationId: add.operationId,
        note: votedSource,
      }),
    );
    dropTarget = cards[1];
    drag(
      // 票の札は付箋の重なりと別の、前の層に描く。
      within(screen.getByTestId(`board-vote-badge-${NOTE_ID}`)).getByRole(
        "button",
        { name: "「いいね」シール 1票を取り消す" },
      ),
      450,
      175,
    );
    const move = latest("note:vote-sticker:move");
    expect(move).toMatchObject({
      stickerId: sticker.id,
      noteId: TARGET_NOTE_ID,
    });
    const votedTarget = {
      ...target,
      dotVoteStickers: [sticker],
      dotVotes: votedSource.dotVotes,
    };
    act(() => {
      socket.simulateServerMessage({
        type: "note:updated",
        operationId: move.operationId,
        note: source,
      });
      socket.simulateServerMessage({
        type: "note:updated",
        operationId: move.operationId,
        note: votedTarget,
      });
    });
    dropTarget = palette;
    drag(
      // 票の札は付箋の重なりと別の、前の層に描く。
      within(
        screen.getByTestId(`board-vote-badge-${TARGET_NOTE_ID}`),
      ).getByRole("button", { name: "「いいね」シール 1票を取り消す" }),
      320,
      700,
    );
    const remove = latest("note:vote-sticker:remove");
    expect(remove).toMatchObject({ stickerId: sticker.id });
    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        operationId: remove.operationId,
        note: target,
      }),
    );
    expect(selectTool).toBeEnabled();
    dropTarget = cards[0];
    drag(within(cards[0]).getByRole("button", { name: "付箋" }), 250, 225);
    expect(latest("note:move:start")).toMatchObject({
      targets: [expect.objectContaining({ noteId: NOTE_ID })],
    });
    expect(latest("note:move:commit")).toMatchObject({
      delta: expect.not.objectContaining({ x: 0, y: 0 }),
    });
    expect(selectTool).toBeEnabled();
  });

  it("ホスト権限%jでシール選択中だけ移動を送信せず、解除後に問いを移動できる", () => {
    const { socket } = connectWithSnapshot(
      [protocolNote({ authorId: OTHER_USER_ID })],
      { phase: buildPhaseStep(3, 2), moveProtocolVersion: 1 },
    );
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    const surface = screen.getByRole("button", { name: "付箋" });
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    function move(pointerId: number): void {
      fireEvent.pointerDown(surface, {
        pointerId,
        button: 0,
        buttons: 1,
        clientX: 100,
        clientY: 100,
      });
      fireEvent.pointerMove(surface, {
        pointerId,
        buttons: 1,
        clientX: 130,
        clientY: 130,
      });
      fireEvent.pointerUp(viewport, {
        pointerId,
        clientX: 250,
        clientY: 200,
      });
    }
    fireEvent.click(palette);
    move(81);
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual(
      expect.objectContaining({ type: expect.stringMatching(/^note:move:/) }),
    );
    fireEvent.click(palette);
    move(82);
    expectSent(socket, {
      type: "note:move:start",
      coordinateSpace: "canvas",
      expectedPhaseRevision: 0,
      targets: [expect.objectContaining({ noteId: NOTE_ID })],
    });
    expectSent(socket, {
      type: "note:move:commit",
      delta: expect.not.objectContaining({ x: 0, y: 0 }),
    });
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual(
      expect.objectContaining({ type: expect.stringMatching(/vote/) }),
    );
  });

  it("2-3でホスト権限%jでも共有済みの他者の問いを移動し、再投票でも再開できる", () => {
    const note = protocolNote({
      authorId: OTHER_USER_ID,
      content: "重なりを解消する問い",
      x: 100,
      y: 100,
      dotVotes: {
        subjective: { ownCount: 0, votedByMe: false },
        objective: { ownCount: 1, votedByMe: true },
      },
      dotVoteStickers: [{ id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 }],
    });
    const { socket } = connectWithSnapshot([note], {
      phase: buildPhaseStep(3, 2),
    });
    const viewport = screen.getByTestId("board-canvas").parentElement;
    if (!viewport) throw new Error("ボードスクローラーがありません");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    const root = screen.getByTestId("room-board-view-root");
    const surface = screen.getByRole("button", { name: "付箋" });
    function move(pointerId: number) {
      fireEvent.pointerDown(surface, {
        pointerId,
        button: 0,
        buttons: 1,
        clientX: 110,
        clientY: 110,
      });
      fireEvent.pointerMove(surface, {
        pointerId,
        buttons: 1,
        clientX: 130,
        clientY: 130,
      });
      fireEvent.pointerMove(root, {
        pointerId,
        buttons: 1,
        clientX: 260,
        clientY: 220,
      });
      fireEvent.pointerUp(root, { pointerId, clientX: 260, clientY: 220 });
    }
    move(81);
    const firstMove = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:move:commit");
    expect(firstMove?.delta).not.toEqual({ x: 0, y: 0 });
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual(
      expect.objectContaining({ type: expect.stringMatching(/vote/) }),
    );
    expect(screen.getByDisplayValue(note.content)).toHaveAttribute("readonly");
    expect(
      document.querySelector(`[data-vote-sticker-id="${STICKER_ID}"]`),
    ).toBeInTheDocument();
    act(() => {
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: firstMove.operationId,
        status: "accepted",
      });
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(4, 2),
        phaseRevision: 1,
        decision: null,
      });
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(3, 2),
        phaseRevision: 2,
        decision: null,
      });
    });
    move(82);
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:move:commit"),
    ).toHaveLength(2);
  });
});

it.each([1, 2, 3] as const)(
  "フェーズ%iで共有許可が発表順に追従し、交代中のドラッグは公開しない",
  (phase) => {
    const sharing = buildSharingState({
      order: sharingOrder,
      status: "active",
      currentIndex: 1,
      results: ["done"],
    });
    const { socket } = connectWithSnapshot(
      [protocolNote({ visibility: "private" })],
      {
        phase: buildPhaseStep(2, phase),
        sharing,
      },
    );
    const toolbar = openPrivateNotesToolbar();
    const root = screen.getByTestId("room-board-view-root");
    const scroller = screen.getByTestId("board-canvas").parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => new DOMRect(0, 0, 500, 400),
    });
    if (phase === 3) {
      const mapPositionArea = screen.getByTestId(
        "idea-value-feasibility-map-plane",
      );
      Object.defineProperty(mapPositionArea, "getBoundingClientRect", {
        value: () => new DOMRect(0, 0, 400, 400),
      });
    }
    mockPrivateToolbarLayout(toolbar);
    function dragPrivate() {
      const handle = within(toolbar).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(handle, {
        pointerId: 1,
        clientX: 650,
        clientY: 120,
      });
      fireEvent.pointerMove(handle, {
        buttons: 1,
        pointerId: 1,
        clientX: 655,
        clientY: 125,
      });
      fireEvent.pointerMove(root, {
        buttons: 1,
        pointerId: 1,
        clientX: 140,
        clientY: 160,
      });
    }
    function receive(next: SharingState) {
      act(() =>
        socket.simulateServerMessage({
          type: "sharing:updated",
          sharing: next,
          timer: {
            status: "running",
            endsAt: Date.now() + 60_000,
            durationMs: 60_000,
          },
          serverNow: Date.now(),
        }),
      );
    }
    const publishes = () =>
      socket.sent.filter(
        (payload) => JSON.parse(payload).type === "note:publish",
      );
    dragPrivate();
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(publishes()).toHaveLength(0);

    const myTurn = {
      ...sharing,
      currentIndex: 0,
      results: [],
      revision: crypto.randomUUID(),
    };
    receive(myTurn);
    expect(toolbar).toHaveTextContent("ひとこと説明しよう");
    dragPrivate();
    expect(screen.getByTestId("private-note-drag-preview")).toBeInTheDocument();
    receive({ ...sharing, revision: crypto.randomUUID() });
    expect(
      screen.queryByTestId("private-note-drag-preview"),
    ).not.toBeInTheDocument();
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(publishes()).toHaveLength(0);

    receive(myTurn);
    dragPrivate();
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(publishes()).toHaveLength(1);
  },
);

function mockPrivateToolbarLayout(toolbar: HTMLElement): void {
  Object.defineProperty(toolbar, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      left: 600,
      top: 0,
      right: 900,
      bottom: 600,
      width: 300,
      height: 600,
    }),
  });
  const noteTops = [100, 256, 412];
  within(toolbar)
    .getAllByTestId("note-card")
    .forEach((card, index) => {
      const top = noteTops[index];
      vi.spyOn(card, "getBoundingClientRect").mockReturnValue({
        x: 600,
        y: top,
        top,
        right: 800,
        bottom: top + 144,
        left: 600,
        width: 200,
        height: 144,
        toJSON: () => ({}),
      });
    });
}

function privateNoteIds(toolbar: HTMLElement): string[] {
  return within(toolbar)
    .getAllByTestId("note-card")
    .map((card) => {
      const noteId = card.getAttribute("data-note-id");
      if (!noteId) throw new Error("付箋IDがありません");
      return noteId;
    });
}

function dropPaletteSticker(kind: "subjective" | "objective"): void {
  const note = screen.getByTestId("note-card");
  vi.spyOn(note, "getBoundingClientRect").mockReturnValue({
    x: 100,
    y: 100,
    top: 100,
    right: 300,
    bottom: 250,
    left: 100,
    width: 200,
    height: 150,
    toJSON: () => ({}),
  });
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: () => note,
  });
  const label =
    kind === "subjective"
      ? /主観 イチオシ！シール 残り/
      : /客観 いいねシール 残り/;
  fireEvent.pointerDown(screen.getByRole("button", { name: label }), {
    pointerId: 8,
    clientX: 320,
    clientY: 24,
  });
  fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
    buttons: 1,
    pointerId: 8,
    clientX: 280,
    clientY: 80,
  });
  fireEvent.pointerUp(screen.getByTestId("room-board-view-root"), {
    pointerId: 8,
    clientX: 150,
    clientY: 175,
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // jsdom にない hit test。シールを持って動かすと盤面がカーソルの下の付箋を調べる。
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: () => null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: nativeElementFromPoint,
  });
  navigationMocks.replace.mockReset();
  notifyMocks.roomDisbanded.mockReset();
});

describe("サーバーメッセージ → 画面反映", () => {
  it("1-1からのsnapshotで遷移を開始し、後続phase:updatedで二重開始しない", () => {
    const { socket } = connectWithSnapshot([]);
    reactTransitionProbe.start.mockClear();

    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        phaseRevision: 1,
        notes: [],
        members: [],
        phase: buildPhaseStep(2),

        decision: null,
        outcomePublished: false,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );

    expect(reactTransitionProbe.start).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("private-notes-dock")).toBeInTheDocument();

    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phaseRevision: 1,
        phase: buildPhaseStep(2),
      }),
    );

    expect(reactTransitionProbe.start).toHaveBeenCalledTimes(1);
  });

  it.each([2, 3] as const)(
    "%i-1から同じフェーズのStep 2へ進んでもマイ付箋を展開したままにする",
    (phase) => {
      const { socket } = connectWithSnapshot([], {
        phase: buildPhaseStep(1, phase),
      });
      reactTransitionProbe.start.mockClear();

      act(() =>
        socket.simulateServerMessage({
          type: "phase:updated",
          phaseRevision: 1,
          phase: buildPhaseStep(2, phase),
        }),
      );

      expect(reactTransitionProbe.start).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "true",
      );
      expect(
        screen.queryByRole("button", { name: "マイ付箋を閉じる" }),
      ).not.toBeInTheDocument();
    },
  );

  it("共有作業中だけ他者のカーソルを表示し、切断時に消す", () => {
    const { socket } = connectWithSnapshot([], { phase: buildPhaseStep(2) });
    act(() =>
      socket.simulateServerMessage({
        type: "cursor:updated",
        cursor: {
          userId: OTHER_USER_ID,
          name: "Taro",
          color: "green",
          x: 30,
          y: 40,
          draggingNoteId: null,
        },
      }),
    );
    expect(screen.getByText("Taro")).toBeInTheDocument();

    act(() =>
      socket.simulateServerMessage({
        type: "cursor:updated",
        cursor: {
          userId: USER_ID,
          name: "Self",
          color: "yellow",
          x: 50,
          y: 60,
          draggingNoteId: null,
        },
      }),
    );
    expect(screen.queryByText("Self")).not.toBeInTheDocument();

    act(() => socket.simulateUnexpectedClose());
    expect(screen.queryByText("Taro")).not.toBeInTheDocument();
  });

  it("実行中の円では停止せず、保存された停止状態は残り時間から再開できる", () => {
    const { socket } = connectWithSnapshot([], { timer: { status: "idle" } });
    fireEvent.click(screen.getByTestId("room-timer"));
    expectSent(socket, { type: "timer:start", durationMs: 180000 });
    act(() =>
      socket.simulateServerMessage({
        type: "timer:updated",
        timer: {
          status: "running",
          endsAt: Date.now() + 30000,
          durationMs: 180000,
        },
        serverNow: Date.now(),
      }),
    );
    fireEvent.click(screen.getByTestId("room-timer"));
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual({
      type: "timer:pause",
    });
    act(() =>
      socket.simulateServerMessage({
        type: "timer:updated",
        timer: { status: "paused", remainingMs: 30000, durationMs: 180000 },
        serverNow: Date.now(),
      }),
    );
    expect(screen.getByRole("timer")).toHaveTextContent("00:30");
    fireEvent.click(screen.getByRole("button", { name: "再開" }));
    expectSent(socket, { type: "timer:resume" });
  });

  it("参加者の円形タイマーはHUDから独立し、工程変更で規定時間を更新する", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1),
      timer: { status: "idle" },
    });
    const controls = screen.getByRole("group", { name: "ルームの操作" });
    expect(controls).not.toContainElement(screen.getByTestId("room-timer"));
    expect(screen.getByRole("timer")).toHaveTextContent("03:00");
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phaseRevision: 1,
        phase: buildPhaseStep(2),
      }),
    );
    expect(screen.getByRole("timer")).toHaveTextContent("06:00");
  });

  it("行き違いの断り（失敗の印なし）は画面に出さず、断られた種類だけを数える", () => {
    const { socket } = connectWithSnapshot([], { phase: buildPhaseStep(4) });
    captureAnalyticsEvent.mockClear();

    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
      }),
    );

    expect(screen.queryByTestId("board-failure-notice")).toBeNull();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      "room_operation_rejected",
      { code: "forbidden", board: "step" },
    );
  });

  it("本人が直す必要のある失敗は、閉じるか状態が届き直すまで帯で出し続ける", () => {
    const { socket } = connectWithSnapshot([], { phase: buildPhaseStep(4) });

    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message: "進行の記録を保存できませんでした。もう一度お試しください。",
      }),
    );

    expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
      "進行の記録を保存できませんでした。もう一度お試しください。",
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByTestId("board-failure-notice")).toBeNull();

    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        kind: "failure",
        message:
          "板に描ける線がいっぱいです。いらない線を消してから描いてください。",
      }),
    );
    expect(screen.getByTestId("board-failure-notice")).toBeInTheDocument();
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phaseRevision: 1,
        phase: buildPhaseStep(5),
        decision: null,
      }),
    );
    expect(screen.queryByTestId("board-failure-notice")).toBeNull();
  });

  it("snapshot の付箋がボードに描画される", () => {
    connectWithSnapshot([protocolNote()]);
    expect(screen.getByDisplayValue("最初の付箋")).toBeInTheDocument();
  });

  it("成果から続けたルームの snapshot で、決定の札を出し、成果の画面へ戻る道と招待を出さない", () => {
    const continuation = buildRoomContinuation();
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
    });
    const cards = screen.getByRole("group", { name: "成果から引き継いだ決定" });
    expect(within(cards).getAllByText(/決定/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "成果の画面へ" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    expect(screen.getByText("タイマー通知音")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "招待" })).toBeNull();
  });

  it("続きのキャンバスでだけ道具の列に「PRD」を出し、札が無ければ 1 枚置く。あればもう置かない", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 1280, 800);
    fireEvent.click(screen.getByRole("button", { name: "企画書" }));
    const places = () =>
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "prd-card:place");
    expect(places()).toHaveLength(1);
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:updated",
        card: { x: 0, y: 0 },
      }),
    );
    expect(screen.getByRole("region", { name: "企画書" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "企画書" }));
    expect(places()).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("成果の盤面では、左上にホームへの道を出す（PC とスマホの帯に 1 つずつ。画面の幅でどちらかだけ見せる）", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    await screen.findByTestId("outcome-rim");
    const homes = screen.getAllByRole("link", { name: "ホームへ戻る" });
    expect(homes).toHaveLength(2);
    for (const home of homes) expect(home).toHaveAttribute("href", "/home");
  });

  it.each([
    ...([1, 2, 3] as const).flatMap((phase) =>
      Array.from({ length: PHASE_STEP_COUNTS[phase] }, (_, index) => ({
        name: `${phase}-${index + 1}`,
        phase: { kind: "step", phase, step: index + 1 },
      })),
    ),
    { name: "ふつうのフリーボード", phase: { kind: "free" } },
  ] as { name: string; phase: RoomPhase }[])(
    "$name には、ホームへの道を出さない",
    ({ phase }) => {
      connectWithSnapshot([], { phase });
      expect(screen.queryByRole("link", { name: "ホームへ戻る" })).toBeNull();
    },
  );

  it("PRD を横に並べて開くと右の欄に出し、依頼文の雛形の欄を開くと PRD は札へ戻す", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
      stitchPrompt: { draft: "", examples: null },
    });
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:updated",
        card: { x: 0, y: 0 },
      }),
    );
    const card = screen.getByRole("region", { name: "企画書" });
    fireEvent.click(
      within(card).getByRole("button", { name: "横に並べて開く" }),
    );
    const side = screen.getByRole("complementary", { name: "企画書" });
    // 手のひらツールのままでも、横の欄で押した操作は盤面のパンに取られない。
    fireEvent.click(screen.getByRole("button", { name: "手のひらツール" }));
    expect(
      fireEvent.pointerDown(
        within(side).getByRole("button", { name: "全画面で開く" }),
        { pointerId: 1, button: 0, pointerType: "mouse" },
      ),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "依頼文の雛形" }));
    expect(
      screen.queryByRole("complementary", { name: "企画書" }),
    ).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("PRD の札の角を引くと左上の位置と幅を送り、届く前から引いた大きさで出す。入り直しても届いた幅で出す", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
      prdCard: { x: 40, y: 80 },
      prdCardWidth: 720,
    });
    const card = screen.getByRole("region", { name: "企画書" });
    expect(card).toHaveInlineStyle({ transform: "scale(2)" });
    const corner = card.querySelector<HTMLElement>(
      '[data-prd-card-corner="se"]',
    );
    if (!corner) throw new Error("角のつまみが無い");
    fireEvent.pointerDown(corner, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: 5000, clientY: 0 });
    fireEvent.pointerUp(corner, { pointerId: 1, clientX: 5000, clientY: 0 });
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "prd-card:resize"),
    ).toEqual([
      { type: "prd-card:resize", x: 40, y: 80, width: PRD_CARD_MAX_WIDTH },
    ]);
    const shown = {
      transform: `scale(${PRD_CARD_MAX_WIDTH / PRD_CARD_WIDTH})`,
    };
    expect(card).toHaveInlineStyle(shown);
    // 幅の知らせと、続けて届く位置だけの知らせ（前の版の画面向け）のどちらの後も、同じ大きさで出す。
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:resized",
        card: { x: 40, y: 80 },
        width: PRD_CARD_MAX_WIDTH,
      }),
    );
    expect(card).toHaveInlineStyle(shown);
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:updated",
        card: { x: 40, y: 80 },
      }),
    );
    expect(card).toHaveInlineStyle(shown);
    vi.unstubAllGlobals();
  });

  it("横の欄から「盤面で開く」で戻ると、盤面を小さく見ていても PRD の札が読める倍率まで寄る", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
    });
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:updated",
        card: { x: 0, y: 0 },
      }),
    );
    const percent = () =>
      Number(
        screen
          .getByRole("button", { name: /ズームを100%に戻す/ })
          .textContent?.replace("%", ""),
      );
    // 続きのキャンバスでは、拡大・縮小は右下の地図の帯にある。
    const zoomOut = screen.getByRole("button", { name: "キャンバスを縮小" });
    for (let i = 0; i < 8; i++) {
      fireEvent.click(zoomOut);
      await act(async () => new Promise((done) => setTimeout(done, 50)));
    }

    await waitFor(() => expect(percent()).toBeLessThan(50));
    fireEvent.click(
      within(screen.getByRole("region", { name: "企画書" })).getByRole(
        "button",
        {
          name: "横に並べて開く",
        },
      ),
    );
    const side = screen.getByRole("complementary", { name: "企画書" });
    fireEvent.click(within(side).getByRole("button", { name: "盤面で開く" }));
    await waitFor(() => expect(percent()).toBeGreaterThanOrEqual(75));
    vi.unstubAllGlobals();
  });

  it("続きのキャンバスに元の成果の AI と PRD のカードを出し、引きずると位置だけを送り、選ぶと先に頼む欄を出す（ADR 0059）", async () => {
    const continuation = buildRoomContinuation();
    const fetch = vi.fn(async (url: string) =>
      String(url).endsWith("/graph")
        ? Response.json(graphResponseFixture())
        : new Response(null, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetch);
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
    });
    const cards = await screen.findByRole("list", {
      name: "AI と企画書のカード",
    });
    expect(fetch).toHaveBeenCalledWith(
      `/api/completed-rooms/${continuation.originRoomId}/graph`,
      expect.anything(),
    );
    const card = within(cards).getByRole("button", { name: /3 画面で作ると/ });
    const placed = () => {
      let node: HTMLElement | null = card;
      while (node && !node.style.left) node = node.parentElement;
      return node;
    };
    const leftBefore = Number.parseFloat(placed()?.style.left ?? "");
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 40, clientY: 0 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 40, clientY: 0 });
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "graph-card:move"),
    ).toHaveLength(1);
    // 届く前も、離した位置に描く（元の位置へ戻ってちらつかない）。
    expect(Number.parseFloat(placed()?.style.left ?? "")).toBe(leftBefore + 40);
    // 押して離すだけなら選ぶ。
    fireEvent.pointerDown(card, { pointerId: 2, clientX: 40, clientY: 0 });
    fireEvent.pointerUp(card, { pointerId: 2, clientX: 40, clientY: 0 });
    fireEvent.click(card);
    expect(
      screen.getByRole("textbox", { name: "AI への指示" }),
    ).toBeInTheDocument();
    // AI に渡すカードを紫の枠で光らせる（見た目だけの線）。
    const glows = screen.getByTestId("board-ask-glows");
    expect(glows).toHaveAttribute("aria-hidden", "true");
    expect(glows.querySelectorAll("[data-ask-glow]")).toHaveLength(1);
    // 頼む欄は下の書く欄と同じ場所に出し、選んでいる間は書く欄を隠す。
    const composer = screen.getByTestId("free-board-composer");
    expect(composer.parentElement).toHaveClass("hidden");
    expect(composer.closest('[data-board-fit-edge="bottom"]')).toContainElement(
      screen.getByTestId("board-ask-bubble"),
    );
    // 選ぶのをやめると、書く欄に戻る。
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByTestId("board-ask-bubble")).toBeNull();
    expect(composer.parentElement).not.toHaveClass("hidden");
    vi.unstubAllGlobals();
  });

  it("右下の地図では物の無い区画を点線で待たせ、空いた PRD の区画へ移ると PRD を開くだけを出し、押すと札を置く", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 1280, 800);
    const map = await screen.findByRole("region", { name: "盤面の地図" });
    const prd = within(map).getByRole("button", { name: "企画書へ移る" });
    expect(prd).toHaveAttribute("data-empty", "true");
    expect(
      within(map).getByRole("button", { name: "成果へ移る" }),
    ).not.toHaveAttribute("data-empty");
    expect(screen.queryByTestId("board-area-start")).toBeNull();
    fireEvent.click(prd);
    const start = await screen.findByTestId("board-area-start");
    expect(within(start).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(
      within(start).getByRole("button", { name: "企画書を開く" }),
    );
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "prd-card:place"),
    ).toHaveLength(1);
    expect(screen.queryByTestId("board-area-start")).toBeNull();
    vi.unstubAllGlobals();
  });

  describe("続きの盤面に入った直後", () => {
    const opening = <p>盤面を開いています</p>;
    const free: RoomPhase = { kind: "free" };

    it("元の成果を読み終えて位置が決まるまで、開く途中の画面を続ける", async () => {
      const continuation = buildRoomContinuation();
      let finish: () => void = () => {};
      const waiting = new Promise<void>((resolve) => {
        finish = resolve;
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          await waiting;
          return new Response(null, { status: 404 });
        }),
      );
      connectWithSnapshot([], {
        initialPhase: free,
        phase: free,
        boardMode: "free",
        continuation,
        outcomeOpening: opening,
      });
      expect(screen.getByText("盤面を開いています")).toBeInTheDocument();
      await act(async () => finish());
      await waitFor(() =>
        expect(screen.queryByText("盤面を開いています")).toBeNull(),
      );
    });

    it("つながらないときは、開く途中の画面で接続の知らせを隠さない", () => {
      const { socket } = renderBoard({
        initialPhase: free,
        outcomeOpening: opening,
      });
      expect(screen.getByText("盤面を開いています")).toBeInTheDocument();
      act(() => socket.simulateUnexpectedClose());
      expect(screen.queryByText("盤面を開いています")).toBeNull();
    });

    it("元の成果の返事が遅いときは、5 秒で盤面を見せる", () => {
      vi.useFakeTimers();
      try {
        vi.stubGlobal(
          "fetch",
          vi.fn(() => new Promise(() => {})),
        );
        connectWithSnapshot([], {
          initialPhase: free,
          phase: free,
          boardMode: "free",
          continuation: buildRoomContinuation(),
          outcomeOpening: opening,
        });
        act(() => vi.advanceTimersByTime(4_900));
        expect(screen.getByText("盤面を開いています")).toBeInTheDocument();
        act(() => vi.advanceTimersByTime(200));
        expect(screen.queryByText("盤面を開いています")).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("ステップのある盤面では出さない", () => {
      renderBoard({ outcomeOpening: opening });
      expect(screen.queryByText("盤面を開いています")).toBeNull();
    });
  });

  it("成果の物の下に「成果」の台紙を敷き、そばの次の道の札から保存・共有・PRD へ進める。使い始めた後も札は 3 つとも残す", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 1280, 800);
    const rim = await screen.findByTestId("outcome-rim");
    expect(rim).toHaveTextContent("成果");
    for (const name of ["持って帰る", "画面案を考える", "企画書を作る"])
      expect(screen.getByRole("button", { name })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "持って帰る" }));
    const dialog = await screen.findByRole("dialog", {
      name: "成果を保存・共有する",
    });
    expect(
      within(dialog).getByRole("button", { name: "テキストを保存" }),
    ).toBeVisible();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(
      within(rim).getByRole("button", { name: "成果を保存・共有する" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "成果を保存・共有する" }),
    ).toBeVisible();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "企画書を作る" }));
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "prd-card:place"),
    ).toHaveLength(1);
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:updated",
        card: { x: 4000, y: 0 },
      }),
    );
    await screen.findByRole("region", { name: "企画書" });
    for (const name of ["持って帰る", "画面案を考える", "企画書を作る"])
      expect(screen.getByRole("button", { name })).toBeVisible();
    // 置いた後に押しても、PRD の札をもう 1 枚置かない（置いた札へ寄る）。
    fireEvent.click(screen.getByRole("button", { name: "企画書を作る" }));
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "prd-card:place"),
    ).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it("次の道の札から PRD を作ると、届いた PRD の 1 枚が丸ごと画面に入るように寄る", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 1280, 800);
    await screen.findByTestId("outcome-rim");
    // 大きく寄せて見ていても、作った 1 枚が切れない。
    const zoomIn = screen.getByRole("button", { name: "キャンバスを拡大" });
    for (let i = 0; i < 6; i++) {
      fireEvent.click(zoomIn);
      await act(async () => new Promise((done) => setTimeout(done, 50)));
    }
    fireEvent.click(screen.getByRole("button", { name: "企画書を作る" }));
    const [placed] = socket.sent
      .map((raw) => JSON.parse(raw) as { type: string; x: number; y: number })
      .filter((message) => message.type === "prd-card:place");
    if (!placed) throw new Error("企画書の札を置く要求が無い");
    act(() =>
      socket.simulateServerMessage({
        type: "prd-card:updated",
        card: { x: placed.x, y: placed.y },
      }),
    );
    const canvas = screen.getByTestId("board-canvas");
    const onScreen = () => {
      const [, tx = "0", ty = "0"] =
        /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(
          canvas.style.transform,
        ) ?? [];
      const zoom = Number(
        canvas.style.transform.match(/scale\(([^)]+)\)/)?.[1] ?? 1,
      );
      const left = Number(tx) + placed.x * zoom;
      const top = Number(ty) + placed.y * zoom;
      return {
        left,
        top,
        right: left + PRD_CARD_WIDTH * zoom,
        bottom: top + PRD_CARD_HEIGHT * zoom,
      };
    };
    await waitFor(() => {
      const rect = onScreen();
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(1280);
      expect(rect.bottom).toBeLessThanOrEqual(800);
    });
    vi.unstubAllGlobals();
  });

  it("成果で見えている所がいっぱいのとき、道具の「企画書」は札を成果の台紙と次の道の札に重ねず右に置く", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 900, 800);
    const rim = await screen.findByTestId("outcome-rim");
    fireEvent.click(screen.getByRole("button", { name: "企画書" }));
    const placed = socket.sent
      .map((raw) => JSON.parse(raw) as { type: string; x: number; y: number })
      .filter((message) => message.type === "prd-card:place");
    expect(placed).toHaveLength(1);
    const rimRight =
      Number.parseFloat(rim.style.left) + Number.parseFloat(rim.style.width);
    expect(rimRight).toBeGreaterThan(0);
    expect(placed[0]?.x).toBeGreaterThanOrEqual(rimRight);
    vi.unstubAllGlobals();
  });

  it("完了して成果の盤面に着いた人の最初の 1 回だけ「一区切り！」を出し、出したら覚えてもらい、選んだ道へ進む", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: false,
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 1280, 800);
    // 課題と問いは、着いた時からアイデアの後ろに集めておく（広がった盤面を先に見せない）。
    expect(trailGathered()).toBe("true");
    const dialog = await screen.findByRole("dialog", { name: "一区切り！" });
    expect(trailGathered()).toBe("true");
    expectSent(socket, { type: "outcome-break:seen" });
    // 見たと覚えた返事が届いても、出している 1 枚は閉じない。
    act(() =>
      socket.simulateServerMessage({
        type: "outcome-break:updated",
        seen: true,
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "企画書を作る" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "一区切り！" })).toBeNull(),
    );
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw) as { type: string })
        .filter((message) => message.type === "prd-card:place"),
    ).toHaveLength(1);
    // どの道で閉じても、課題と問いは元の場所に広がる。
    expect(trailGathered()).toBe("false");
    // 閉じた後も、同じ次の道が台紙のそばの札に残る。
    expect(screen.getByRole("button", { name: "持って帰る" })).toBeVisible();
    vi.unstubAllGlobals();
  });

  it.each([
    ["持って帰る", "成果を保存・共有する"],
    ["成果を保存・共有する", "成果を保存・共有する"],
    ["次の一歩と検証の道具", "次の一歩と検証の道具"],
  ])(
    "盤面の「%s」から開いた欄を Esc で閉じると、開いたボタンへフォーカスが戻る",
    async (buttonName, dialogName) => {
      const continuation = buildRoomContinuation();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).endsWith(
            `/api/completed-rooms/${continuation.originRoomId}`,
          )
            ? Response.json(
                completedRoomFixture({ roomId: continuation.originRoomId }),
              )
            : new Response(null, { status: 404 }),
        ),
      );
      connectWithSnapshot([], {
        phase: { kind: "free" },
        boardMode: "free",
        continuation,
      });
      const button = await screen.findByRole("button", { name: buttonName });
      button.focus();
      fireEvent.click(button);
      const dialog = await screen.findByRole("dialog", { name: dialogName });
      await waitFor(() =>
        expect(dialog.contains(document.activeElement)).toBe(true),
      );
      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(button).toHaveFocus());
      vi.unstubAllGlobals();
    },
  );

  it("2 人目には始まった道に見本を添え、「持って帰る」で保存・共有の 1 枚へ移る", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: false,
      prdCard: { x: 4000, y: 0 },
    });
    const dialog = await screen.findByRole("dialog", { name: "一区切り！" });
    expect(
      within(dialog)
        .getByRole("button", { name: /企画書を開く/ })
        .querySelector("[data-path-thumb]"),
    ).not.toBeNull();
    expect(
      within(dialog)
        .getByRole("button", { name: "画面案を考える" })
        .querySelector("[data-path-thumb]"),
    ).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "持って帰る" }));
    const exportDialog = await screen.findByRole("dialog", {
      name: "成果を保存・共有する",
    });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "一区切り！" })).toBeNull(),
    );
    await waitFor(() =>
      expect(exportDialog.contains(document.activeElement)).toBe(true),
    );
    // 開いたボタンは「一区切り！」ごと消えているので、盤面に残る同じ道の札へ戻す。
    fireEvent.keyDown(exportDialog, { key: "Escape" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "持って帰る" })).toHaveFocus(),
    );
    vi.unstubAllGlobals();
  });

  it.each([
    [
      "展示のデモの成果では、「画面案を考える」で用意した絵を置き、外の AI へ渡す欄を開かない",
      "lunch",
    ],
    [
      "ふつうの成果では、「画面案を考える」で依頼文の欄を開き、見本の絵を置かない",
      undefined,
    ],
  ] as const)("%s", async (_name, demoTheme) => {
    const continuation = { ...buildRoomContinuation(), demoTheme };
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requested.push(url);
        if (url.startsWith("/demo/")) return new Response("webp");
        return url.endsWith(`/api/completed-rooms/${continuation.originRoomId}`)
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 });
      }),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: false,
      stitchPrompt: { draft: null, examples: { status: "idle" } },
    });
    const dialog = await screen.findByRole("dialog", { name: "一区切り！" });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "画面案を考える" }),
    );
    const panel = () => screen.queryByRole("textbox", { name: /Stitch|画面/ });
    if (demoTheme) {
      await waitFor(() =>
        expect(
          requested.filter((url) => url.includes("/images?")).length,
        ).toBeGreaterThan(0),
      );
      expect(requested.filter((url) => url.startsWith("/demo/"))).toEqual([
        "/demo/lunch-1.webp",
        "/demo/lunch-2.webp",
        "/demo/lunch-3.webp",
      ]);
      expect(panel()).toBeNull();
    } else {
      await waitFor(() => expect(panel()).not.toBeNull());
      expect(requested.filter((url) => url.startsWith("/demo/"))).toEqual([]);
    }
    expect(socket.sent.some((raw) => raw.includes("stitch-prompt:"))).toBe(
      false,
    );
    // 展示では次の人へすぐ始め直せる。ふつうのルームには出さない。
    expect(screen.queryAllByRole("link", { name: "次のデモ" })).toHaveLength(
      demoTheme ? 1 : 0,
    );
    vi.unstubAllGlobals();
  });

  it("元の成果の場面があれば、まとめマップの札から検討の経緯を開ける（場面は必ず 1 件以上）", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
      outcomeHistory: <div />,
    });
    expect(
      await screen.findByRole("button", { name: "検討の経緯を見る" }),
    ).toBeVisible();
    vi.unstubAllGlobals();
  });

  it("「成果」のつまみの小さな入口から、成果の画面と同じ次の一歩と調査の道具を開く。開いただけでは AI に頼まない", async () => {
    const continuation = buildRoomContinuation();
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, _init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith(`/api/completed-rooms/${continuation.originRoomId}`))
          return Response.json(
            completedRoomFixture({ roomId: continuation.originRoomId }),
          );
        // 盤面に入ったときはまだ次の一歩が無く、開いた欄で読み直したときに増えている。
        if (url.includes("/follow-through"))
          return Response.json(
            followThroughCalls++ === 0
              ? followThroughResponseFixture({
                  revision: followThroughResponseFixture().revision - 1,
                  plan: {
                    ...followThroughResponseFixture().plan,
                    steps: [],
                  },
                })
              : followThroughResponseFixture(),
          );
        return new Response(null, { status: 404 });
      },
    );
    let followThroughCalls = 0;
    vi.stubGlobal("fetch", fetchMock);
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    const rim = await screen.findByTestId("outcome-rim");
    // 主役ではないので、台紙の中に札として置かず、つまみの入口に畳む。
    const entry = await within(rim).findByRole("button", {
      name: "次の一歩と検証の道具",
    });
    expect(rim.parentElement?.querySelector("[data-outcome-tools]")).toBeNull();
    fireEvent.click(entry);
    const dialog = await screen.findByRole("dialog", {
      name: "次の一歩と検証の道具",
    });
    expect(
      await within(dialog).findByRole("region", { name: "次の一歩" }),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("region", { name: "採用案を次に進める" }),
    ).toBeVisible();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
    // 欄で読んだ次の一歩は、盤面の「次に試すこと」の札にも出る。
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(
      await screen.findByText(
        /同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く/,
      ),
    ).toBeVisible();
    // 担当の名前は盤面の札に出さない。
    for (const step of followThroughResponseFixture().plan.steps)
      expect(screen.queryByText(step.owner)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("カレンダーの予定から戻ってきた成果の盤面では、次の一歩と検証の道具を開いて「おかえりなさい」を出す。印は 1 度だけ読む", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/api/completed-rooms/${continuation.originRoomId}`))
          return Response.json(
            completedRoomFixture({ roomId: continuation.originRoomId }),
          );
        if (url.includes("/follow-through"))
          return Response.json(followThroughResponseFixture());
        return new Response(null, { status: 404 });
      }),
    );
    rememberCheckInReturn(continuation.originRoomId);
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    const dialog = await screen.findByRole("dialog", {
      name: "次の一歩と検証の道具",
    });
    expect(await within(dialog).findByText(/おかえりなさい/)).toBeVisible();
    expect(consumeCheckInReturn(continuation.originRoomId)).toBe(false);
    vi.unstubAllGlobals();
  });

  it("カレンダーから戻った人がまだ一区切りを見ていなくても、窓を重ねず、道具を閉じてから一区切りを出す", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/api/completed-rooms/${continuation.originRoomId}`))
          return Response.json(
            completedRoomFixture({ roomId: continuation.originRoomId }),
          );
        if (url.includes("/follow-through"))
          return Response.json(followThroughResponseFixture());
        return new Response(null, { status: 404 });
      }),
    );
    rememberCheckInReturn(continuation.originRoomId);
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: false,
    });
    screen.getByTestId("board-scroller").getBoundingClientRect = () =>
      new DOMRect(0, 0, 1280, 800);
    const tools = await screen.findByRole("dialog", {
      name: "次の一歩と検証の道具",
    });
    expect(await within(tools).findByText(/おかえりなさい/)).toBeVisible();
    expect(trailGathered()).toBe("false");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("dialog", { name: "一区切り！" })).toBeNull();
    fireEvent.keyDown(tools, { key: "Escape" });
    expect(
      await screen.findByRole("dialog", { name: "一区切り！" }),
    ).toBeVisible();
    // 一度広げて見せた札は、後から出ても集め直さない。
    expect(trailGathered()).toBe("false");
    vi.unstubAllGlobals();
  });

  it.each([
    { width: 390, height: 844, shown: "決めた札を幅いっぱいに出す" },
    { width: 1280, height: 800, shown: "次に試すことと道の札まで全体を収める" },
  ])(
    "成果を開いた直後、幅 $width のとき、$shown",
    async ({ width, height }) => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        matches: query === PHONE_BOARD_QUERY && width < 640,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
      const continuation = buildRoomContinuation();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.endsWith(`/api/completed-rooms/${continuation.originRoomId}`))
            return Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            );
          if (url.includes("/follow-through"))
            return Response.json(followThroughResponseFixture());
          return new Response(null, { status: 404 });
        }),
      );
      onTestFinished(() => {
        window.matchMedia = original;
        vi.unstubAllGlobals();
      });
      connectWithSnapshot([], {
        phase: { kind: "free" },
        boardMode: "free",
        continuation,
        outcomeBreakSeen: true,
      });
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, width, height);
      const canvas = screen.getByTestId("board-canvas");
      const cards = continuationStackBounds(continuation);
      const steps = outcomeItemRects(continuation, [], ["nextSteps"]).get(
        "nextSteps",
      );
      if (!cards || !steps) throw new Error("成果の札がない");
      await screen.findByTestId("outcome-rim");
      const camera = () => {
        const [x = 0, , , zoom = 0] = (
          canvas.style.transform.match(/-?[\d.]+(?=px|\))/g) ?? []
        ).map(Number);
        return { x, zoom };
      };
      // 合わせる前は等倍。
      await waitFor(() => expect(camera().zoom).toBeLessThan(1));
      const { x, zoom } = camera();
      // 決めた札は、どの幅でも左右が画面に入る。
      expect(cards.x * zoom + x).toBeGreaterThanOrEqual(0);
      expect((cards.x + cards.width) * zoom + x).toBeLessThanOrEqual(width);
      if (width < 640) expect(cards.width * zoom).toBeGreaterThan(width * 0.6);
      else {
        const rim = outcomeRimBounds([cards, steps]);
        const tag = rim && nextPathTags(rim, [cards])[2]?.bounds;
        if (!tag) throw new Error("道の札がない");
        expect(steps.x * zoom + x).toBeGreaterThanOrEqual(0);
        expect((tag.x + tag.width) * zoom + x).toBeLessThanOrEqual(width);
      }
    },
  );

  describe("次の道の札と盤面", () => {
    async function openOutcome(width: number, height: number) {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        matches:
          (query === PHONE_BOARD_QUERY && width < 640) ||
          (query === SIDE_PANEL_BOARD_QUERY && width >= 1100),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
      const continuation = buildRoomContinuation();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).endsWith(
            `/api/completed-rooms/${continuation.originRoomId}`,
          )
            ? Response.json(
                completedRoomFixture({ roomId: continuation.originRoomId }),
              )
            : new Response(null, { status: 404 }),
        ),
      );
      onTestFinished(() => {
        window.matchMedia = original;
        vi.unstubAllGlobals();
      });
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        boardMode: "free",
        continuation,
        outcomeBreakSeen: true,
        stitchPrompt: { draft: null, examples: { status: "idle" } },
      });
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, width, height);
      await screen.findByTestId("outcome-rim");
      const canvas = screen.getByTestId("board-canvas");
      await waitFor(() =>
        expect(canvas.style.transform).not.toContain("scale(1)"),
      );
      const settle = () =>
        act(async () => new Promise((done) => setTimeout(done, 400)));
      await settle();
      return { socket, canvas, settle };
    }

    it("スマホで画面案の欄を開いて閉じると、押す前の見え方のまま", async () => {
      const { canvas, settle } = await openOutcome(390, 844);
      const before = canvas.style.transform;
      fireEvent.click(screen.getByRole("button", { name: "画面案を考える" }));
      await screen.findByRole("textbox", { name: "Stitch への依頼文" });
      await settle();
      fireEvent.click(
        within(screen.getByRole("complementary")).getByRole("button", {
          name: /閉じる/,
        }),
      );
      await settle();
      expect(canvas.style.transform).toBe(before);
    });

    it("スマホで企画書を開いて閉じると、札が後から届いても、押す前の見え方のまま。もう一度開いて閉じても変わらない", async () => {
      const { socket, canvas, settle } = await openOutcome(390, 844);
      const before = canvas.style.transform;
      for (let round = 0; round < 2; round++) {
        fireEvent.click(screen.getByRole("button", { name: "企画書を作る" }));
        if (round === 0)
          act(() =>
            socket.simulateServerMessage({
              type: "prd-card:updated",
              card: { x: 4000, y: 0 },
            }),
          );
        const dialog = await screen.findByRole("dialog");
        await settle();
        fireEvent.keyDown(dialog, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await settle();
        expect(canvas.style.transform).toBe(before);
      }
    });

    it("PC では続けて「企画書を作る」を押すと、画面案の依頼文の欄を閉じる", async () => {
      await openOutcome(1280, 800);
      fireEvent.click(screen.getByRole("button", { name: "画面案を考える" }));
      await screen.findByRole("textbox", { name: "Stitch への依頼文" });
      fireEvent.click(screen.getByRole("button", { name: "企画書を作る" }));
      await waitFor(() =>
        expect(
          screen.queryByRole("textbox", { name: "Stitch への依頼文" }),
        ).toBeNull(),
      );
    });

    it("企画書を横に並べると、成果と道の札が画面に入るように寄せる。欄を閉じても見ている所は動かさない", async () => {
      const { socket, canvas, settle } = await openOutcome(1440, 800);
      act(() =>
        socket.simulateServerMessage({
          type: "prd-card:updated",
          card: { x: 4000, y: 0 },
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: "企画書を作る" }));
      await settle();
      fireEvent.click(screen.getByRole("button", { name: "横に並べて開く" }));
      await waitFor(() => {
        const [x = 0, , , zoom = 0] = (
          canvas.style.transform.match(/-?[\d.]+(?=px|\))/g) ?? []
        ).map(Number);
        const rim = Number.parseFloat(
          screen.getByTestId("outcome-rim").style.left,
        );
        const last = screen.getByRole("button", { name: "企画書を作る" }).style;
        const right =
          Number.parseFloat(last.left) + Number.parseFloat(last.width);
        expect(rim * zoom + x).toBeGreaterThanOrEqual(0);
        expect(right * zoom + x).toBeLessThanOrEqual(1440);
      });
      // 滑らかな動きが止まるのを待つ。
      let shown = "";
      await waitFor(
        async () => {
          shown = canvas.style.transform;
          await settle();
          expect(canvas.style.transform).toBe(shown);
        },
        { timeout: 4000 },
      );
      fireEvent.click(
        within(screen.getByRole("complementary", { name: "企画書" })).getByRole(
          "button",
          { name: /閉じる/ },
        ),
      );
      await settle();
      expect(canvas.style.transform).toBe(shown);
    });

    it("新しく書いたふきだしは、台紙と札の段をよけた所へ置いてもらう", async () => {
      const { socket } = await openOutcome(1440, 900);
      submitPrivateNote("駅前で朝市");
      const { placementArea: area } = socket.sent
        .map((raw) => JSON.parse(raw))
        .find((message) => message.type === "note:create");
      for (const name of ["持って帰る", "画面案を考える", "企画書を作る"]) {
        const { left, top, width, height } = screen.getByRole("button", {
          name,
        }).style;
        const [x, y, w, h] = [left, top, width, height].map(Number.parseFloat);
        const apart =
          x >= area.x + area.width ||
          x + w <= area.x ||
          y >= area.y + area.height ||
          y + h <= area.y;
        expect(apart).toBe(true);
      }
    });
  });

  it("ほかの成果の印では、次の一歩と検証の道具を開かない", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    const other = "99999999-9999-4999-8999-999999999999";
    rememberCheckInReturn(other);
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    await screen.findByTestId("outcome-rim");
    expect(
      screen.queryByRole("dialog", { name: "次の一歩と検証の道具" }),
    ).toBeNull();
    expect(consumeCheckInReturn(other)).toBe(true);
    vi.unstubAllGlobals();
  });

  it("盤面の「持って帰る」で出る成果のコピーは、成果の画面と同じ決めた内容と次の一歩から作る", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T10:00:00+09:00"));
    const continuation = buildRoomContinuation();
    const completed = completedRoomFixture({
      roomId: continuation.originRoomId,
    });
    const followThrough = followThroughResponseFixture();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/api/completed-rooms/${continuation.originRoomId}`))
          return Response.json(completed);
        if (url.includes("/follow-through"))
          return Response.json(followThrough);
        return new Response(null, { status: 404 });
      }),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    // 成果を読むだけの表示と同じ組み立て（completed-outcome-view）で、保存・共有の部品に渡す。
    const pageOutcome = {
      issue: completed.decisions.find((d) => d.phase === 1)?.content ?? null,
      hmw: completed.decisions.find((d) => d.phase === 2)?.content ?? null,
      idea: completed.decisions.find((d) => d.phase === 3)?.content ?? "",
    };
    const page = render(
      <OutcomeExportActions
        outcome={pageOutcome}
        nextSteps={followThrough.plan.steps}
      />,
    );
    fireEvent.click(
      within(page.container).getByRole("button", { name: "成果をコピー" }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const pageText = writeText.mock.calls[0]?.[0];
    page.unmount();

    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    await screen.findByText(
      /同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く/,
    );
    fireEvent.click(screen.getByRole("button", { name: "持って帰る" }));
    const dialog = await screen.findByRole("dialog", {
      name: "成果を保存・共有する",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "成果をコピー" }),
    );
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1]?.[0]).toBe(pageText);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("元の成果を見られない人には「次の一歩と検証の道具」の入口を出さず、調査の道具も読まない", async () => {
    const continuation = buildRoomContinuation();
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL) => new Response(null, { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).endsWith(
            `/api/completed-rooms/${continuation.originRoomId}`,
          ),
        ),
      ).toBe(true),
    );
    await act(async () => {});
    expect(
      screen.queryByRole("button", { name: "次の一歩と検証の道具" }),
    ).toBeNull();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/reflection"),
      ),
    ).toBe(false);
    vi.unstubAllGlobals();
  });

  it.each(["持って帰る", "画面案を考える", "盤面を見る", "閉じる"])(
    "「一区切り！」を「%s」で閉じても、課題と問いが元の場所に広がる",
    async (name) => {
      const continuation = buildRoomContinuation();
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) =>
          String(input).endsWith(
            `/api/completed-rooms/${continuation.originRoomId}`,
          )
            ? Response.json(
                completedRoomFixture({ roomId: continuation.originRoomId }),
              )
            : new Response(null, { status: 404 }),
        ),
      );
      connectWithSnapshot([], {
        phase: { kind: "free" },
        boardMode: "free",
        continuation,
        outcomeBreakSeen: false,
      });
      const dialog = await screen.findByRole("dialog", { name: "一区切り！" });
      expect(trailGathered()).toBe("true");
      fireEvent.click(within(dialog).getByRole("button", { name }));
      await waitFor(() => expect(trailGathered()).toBe("false"));
      vi.unstubAllGlobals();
    },
  );

  it("成果を読めず「一区切り！」が出ないときは、課題と問いを広げておく", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );
    connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
      outcomeBreakSeen: false,
    });
    await waitFor(() => expect(trailGathered()).toBe("false"));
    expect(screen.queryByRole("dialog", { name: "一区切り！" })).toBeNull();
    vi.unstubAllGlobals();
  });

  it("もう一区切りを見た人には出さない", async () => {
    const continuation = buildRoomContinuation();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith(
          `/api/completed-rooms/${continuation.originRoomId}`,
        )
          ? Response.json(
              completedRoomFixture({ roomId: continuation.originRoomId }),
            )
          : new Response(null, { status: 404 }),
      ),
    );
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation,
      outcomeBreakSeen: true,
    });
    expect(trailGathered()).toBe("false");
    await screen.findByTestId("outcome-rim");
    expect(trailGathered()).toBe("false");
    expect(screen.queryByRole("dialog", { name: "一区切り！" })).toBeNull();
    expect(socket.sent.some((raw) => raw.includes("outcome-break:seen"))).toBe(
      false,
    );
    vi.unstubAllGlobals();
  });

  it("自分の AI が待ち受けていれば、雛形の欄の下から今の下書きを添えて頼み、届いた答えが欄に入り、頼む前の文に戻せる", () => {
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      boardMode: "free",
      continuation: buildRoomContinuation(),
      stitchPrompt: { draft: "前の下書き", examples: null },
      aiRequests: { requests: [], listeningForMs: 60_000 },
    });
    fireEvent.click(screen.getByRole("button", { name: "依頼文の雛形" }));
    const editor = screen.getByRole("textbox", { name: "Stitch への依頼文" });
    expect(editor).toHaveValue("前の下書き");
    fireEvent.change(
      screen.getByRole("textbox", { name: "自分の AI に頼むこと" }),
      { target: { value: "もっと短く" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "頼む" }));
    expectSent(socket, {
      type: "ai-request:create",
      request: {
        kind: "stitch-prompt",
        message: "もっと短く",
        draft: "前の下書き",
      },
    });
    const waiting = stitchAiRequestFixture({
      message: "もっと短く",
      before: "前の下書き",
    });
    act(() =>
      socket.simulateServerMessage({
        type: "ai-requests:updated",
        state: { requests: [waiting], listeningForMs: 60_000 },
      }),
    );
    expect(editor).toHaveAttribute("readonly");
    act(() =>
      socket.simulateServerMessage({
        type: "ai-requests:updated",
        state: {
          requests: [
            answeredStitchAiRequestFixture({
              ...waiting,
              status: "answered",
              after: "短くした下書き",
            }),
          ],
          listeningForMs: 60_000,
        },
      }),
    );
    expect(editor).toHaveValue("短くした下書き");
    expect(editor).not.toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("button", { name: "頼む前の文に戻す" }));
    expect(editor).toHaveValue("前の下書き");
    expectSent(socket, { type: "stitch-prompt:draft", body: "前の下書き" });
  });

  it("続きのキャンバスでないフリーボードには「PRD」を出さない", () => {
    connectWithSnapshot([], { phase: { kind: "free" }, boardMode: "free" });
    expect(screen.queryByRole("button", { name: "企画書" })).toBeNull();
  });

  it("snapshotの2軸マップを描画し、広さ変更をRoomDOへ送る", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(3, 3),
      ideaMapSizeLevel: 2,
      ideaMapSizeInitialized: true,
    });

    expect(screen.getByTestId("board-canvas")).toContainElement(
      screen.getByTestId("idea-value-feasibility-map"),
    );
    const map = screen.getByTestId("idea-value-feasibility-map-plane");
    expect(map).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "マップを広くする" }));
    expectSent(socket, { type: "idea-map:resize", sizeLevel: 3 });
  });

  it("移動可能ステップで付箋を選択すると最前面への永続移動を送信する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2),
    });
    const surface = within(screen.getByTestId("note-card")).getByRole(
      "button",
      { name: "付箋" },
    );

    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });

    expectSent(socket, { type: "note:bring-to-front", noteId: NOTE_ID });
  });

  it("選択中でも確定後は共有された重なり順を優先する", () => {
    const selected = protocolNote({
      id: NOTE_ID,
      content: "選択中の付箋",
      stackOrder: 1,
    });
    const other = protocolNote({
      id: TARGET_NOTE_ID,
      content: "別の参加者が選ぶ付箋",
      stackOrder: 2,
    });
    const { socket } = connectWithSnapshot([selected, other], {
      phase: buildPhaseStep(2),
    });
    const selectedCard = screen
      .getByDisplayValue("選択中の付箋")
      .closest<HTMLElement>("[data-testid='note-card']");
    const otherCard = screen
      .getByDisplayValue("別の参加者が選ぶ付箋")
      .closest<HTMLElement>("[data-testid='note-card']");
    if (!selectedCard || !otherCard) throw new Error("付箋が見つかりません");

    const surface = within(selectedCard).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });

    expect(selectedCard.parentElement).toHaveStyle({ zIndex: "2147483647" });

    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: { ...selected, stackOrder: 3 },
      }),
    );
    expect(selectedCard).toHaveAttribute("data-selected", "true");
    expect(selectedCard.parentElement).toHaveStyle({ zIndex: "3" });

    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: { ...other, stackOrder: 4 },
      }),
    );
    expect(selectedCard.parentElement).toHaveStyle({ zIndex: "3" });
    expect(otherCard.parentElement).toHaveStyle({ zIndex: "4" });
  });

  it("移動不可ステップでは付箋を選択しても最前面への永続移動を送信しない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(4),
    });
    const card = screen.getByTestId("note-card");
    const surface = within(card).getByRole("button", { name: "付箋" });

    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });

    expect(card).toHaveAttribute("data-selected", "true");
    expect(
      socket.sent.map((payload) => JSON.parse(payload)),
    ).not.toContainEqual(
      expect.objectContaining({ type: "note:bring-to-front" }),
    );
  });

  it.each(["private", "shared"] as const)(
    "%sの共有・戻すボタンを置かず、Enterやクリックで可視性を変えない",
    (visibility) => {
      const { socket } = connectWithSnapshot([protocolNote({ visibility })], {
        phase: buildPhaseStep(2),
      });
      openPrivateNotesToolbar();
      expect(
        screen.queryByRole("button", { name: "ボードに共有" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "マイ付箋へ戻す" }),
      ).not.toBeInTheDocument();
      const note = screen.getByRole("button", { name: "付箋" });
      fireEvent.click(note);
      fireEvent.keyDown(note, { key: "Enter" });
      fireEvent.keyDown(
        within(screen.getByTestId("note-card")).getByRole("textbox"),
        { key: "Escape" },
      );
      expect(
        socket.sent.some((message) =>
          /"type":"note:(publish|unpublish)"/.test(message),
        ),
      ).toBe(false);
    },
  );

  it("HMWのサンプル付箋はタイマー開始後も保存せず参照表示する", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1, 2),
      timer: { status: "idle" },
    });

    const sentMessages = () =>
      socket.sent.map((payload) => JSON.parse(payload) as { type?: string });

    // 初期スナップショットのタイマーは idle。
    expect(
      sentMessages().some((message) => message.type === "note:create"),
    ).toBe(false);

    act(() => {
      socket.simulateServerMessage({
        type: "timer:updated",
        timer: {
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        },
        serverNow: Date.now(),
      });
    });

    // タイマー開始後も HMW の例示を付箋として保存しない。
    expect(
      sentMessages().some((message) => message.type === "note:create"),
    ).toBe(false);

    expect(screen.getByTestId("example-note-1")).toBeVisible();
    expect(screen.getByTestId("example-note-2")).toBeVisible();
  });

  it.each([1, 3] as const)("%i-1では例付箋を表示しない", (phase) => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1, phase),
      timer: { status: "idle" },
    });

    expect(screen.queryAllByTestId(/^example-note-/)).toHaveLength(0);
    expect(
      socket.sent.some((payload) => payload.includes('"type":"note:create"')),
    ).toBe(false);
  });

  it("移動可能ステップでも個人付箋の選択では最前面への永続移動を送信しない", () => {
    const { socket } = connectWithSnapshot(
      [protocolNote({ visibility: "private", content: "個人付箋" })],
      { phase: buildPhaseStep(2) },
    );
    const toolbar = openPrivateNotesToolbar();
    const card = within(toolbar).getByTestId("note-card");
    const surface = within(card).getByRole("button", { name: "付箋" });

    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });

    expect(card).toHaveAttribute("data-selected", "true");
    expect(
      socket.sent.map((payload) => JSON.parse(payload)),
    ).not.toContainEqual(
      expect.objectContaining({ type: "note:bring-to-front" }),
    );
  });

  it("結果ステップのホストが付箋を決定すると note:decide を送信する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-adopt-mode",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 最初の付箋" }),
    );

    expect(socket.sent).toContain(
      JSON.stringify({ type: "note:decide", noteId: NOTE_ID }),
    );
  });

  // スマホ縦は下の台が無いので、押せないままだと、やめることも選び直すこともできない。
  it.each<[string, (socket: FakeWebSocket, press: () => void) => void]>([
    [
      "送れなかった",
      (socket, press) => {
        // 閉じ始めていて送れないが、切れた知らせはまだ届いていない。
        socket.readyState = 2;
        press();
        socket.readyState = 1;
      },
    ],
    [
      "サーバーに断られた",
      (socket, press) => {
        press();
        act(() =>
          socket.simulateServerMessage({
            type: "error",
            code: "forbidden",
            message: "この操作は許可されていません",
          }),
        );
      },
    ],
  ])("スマホ縦でも、決定を%sら、もう一度押せる", (_name, fail) => {
    mockPhoneWidth();
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });
    const press = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "採用する付箋: 最初の付箋" }),
      );
    fail(socket, press);
    socket.sent.length = 0;
    press();
    expectSent(socket, { type: "note:decide", noteId: NOTE_ID });
    // 送った決定の返事を待つ間は、もう 1 枚を押させない。
    expect(
      screen.queryByRole("button", { name: /^採用する付箋:/ }),
    ).not.toBeInTheDocument();
  });

  it("決選投票は選んだ付箋と今の工程を phase:runoff で送り、予告が届くまで押せなくする", () => {
    const secondId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const { socket } = connectWithSnapshot(
      [
        protocolNote(),
        protocolNote({ id: secondId, content: "二つ目の付箋", x: 400 }),
      ],
      { phase: buildPhaseStep(5) },
    );
    fireEvent.click(screen.getByRole("button", { name: "決選投票" }));
    expect(socket.sent).toEqual([]);
    const start = within(screen.getByTestId("runoff-picking-bar")).getByRole(
      "button",
      { name: "始める" },
    );
    fireEvent.click(start);
    expectSent(socket, {
      type: "phase:runoff",
      expectedPhase: buildPhaseStep(5),
      expectedRevision: 0,
      candidateNoteIds: [NOTE_ID, secondId],
    });
    expect(start).toBeDisabled();
  });

  it("決選投票を送れなかったら、つなぎ直さなくても同じ付箋でもう一度始められる", () => {
    const secondId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const { socket } = connectWithSnapshot(
      [
        protocolNote(),
        protocolNote({ id: secondId, content: "二つ目の付箋", x: 400 }),
      ],
      { phase: buildPhaseStep(5) },
    );
    fireEvent.click(screen.getByRole("button", { name: "決選投票" }));
    const start = within(screen.getByTestId("runoff-picking-bar")).getByRole(
      "button",
      { name: "始める" },
    );
    // 閉じ始めていて送れないが、切れた知らせはまだ届いていない。
    socket.readyState = 2;
    fireEvent.click(start);
    expect(socket.sent).toEqual([]);
    expect(start).toBeEnabled();

    socket.readyState = 1;
    fireEvent.click(start);
    expectSent(socket, {
      type: "phase:runoff",
      expectedPhase: buildPhaseStep(5),
      expectedRevision: 0,
      candidateNoteIds: [NOTE_ID, secondId],
    });
    expect(start).toBeDisabled();
  });

  it("最終案の決定後もボードを保ち、ホストの完了操作と公開通知で成果を表示する", async () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5, 3),

      timer: { status: "ended", durationMs: 600_000 },
      decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
      carryovers: [
        buildCarryover({ phase: 1, content: "課題" }),
        buildCarryover({ phase: 2, content: "問い" }),
      ],
    });
    expect(screen.getByTestId("room-board-view-root")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "完了して成果を表示" }));
    expectSent(socket, { type: "outcome:publish" });
    expect(screen.getByTestId("room-board-view-root")).toBeVisible();
    // 付箋にしなかった書きかけは、完了したら残さない。
    const draftKey = roomWritingStorageKey("composer:v1", USER_ID, ROOM_ID);
    sessionStorage.setItem(draftKey, "書きかけ");
    act(() =>
      socket.simulateServerMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    expect(sessionStorage.getItem(draftKey)).toBeNull();
    await finishDecidedCard();
    expect(
      screen.getByRole("heading", { name: "チームで決めた成果" }),
    ).toBeVisible();
  });

  // 「決定する」モードは各自の画面だけが持つ。ほかの参加者へ届くのは決定そのものだけ。
  it("決定するモードで候補に乗せても、ほかの参加者へ何も送らない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-adopt-mode",
    );
    const target = screen.getByRole("button", {
      name: "採用する付箋: 最初の付箋",
    });
    const sentBefore = socket.sent.length;

    fireEvent.pointerEnter(target);
    fireEvent.pointerLeave(target);
    fireEvent.focus(target);
    fireEvent.blur(target);
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    fireEvent.click(screen.getByRole("button", { name: "決定" }));

    expect(socket.sent.slice(sentBefore)).toEqual([]);
  });

  it("普通のモードに切り替えた人は、ほかの人が決定して取り消しても普通のモードのまま、決定は画面に出る", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
      "data-adopt-mode",
    );

    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: { phase: 1, noteId: NOTE_ID, decidedBy: OTHER_USER_ID },
      }),
    );
    expect(screen.getByTestId("note-card")).toHaveAttribute(
      "data-decided",
      "true",
    );
    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: null,
      }),
    );

    expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
      "data-adopt-mode",
    );
    expect(screen.getByRole("button", { name: "決定" })).toBeInTheDocument();
  });

  it("決定が届いた人の画面だけで祝い、入り直したときに残っている決定では祝わない", () => {
    vi.useFakeTimers();
    const burst = vi.spyOn(particleBurst, "emitParticles");
    try {
      const decision = {
        phase: 1 as const,
        noteId: NOTE_ID,
        decidedBy: OTHER_USER_ID,
      };
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(5),
        decision,
      });
      act(() => vi.advanceTimersByTime(1_000));
      expect(burst).not.toHaveBeenCalled();
      const update = (next: typeof decision | null) => {
        act(() =>
          socket.simulateServerMessage({
            type: "decision:updated",
            decision: next,
          }),
        );
        act(() => vi.advanceTimersByTime(1_000));
      };
      update(decision);
      update(null);
      expect(burst).not.toHaveBeenCalled();
      update(decision);
      expect(burst).toHaveBeenCalledTimes(1);
    } finally {
      burst.mockRestore();
      vi.useRealTimers();
    }
  });

  it("決定するモードのままの人は、ほかの人が決定して取り消すと、決定するモードで選び直せる", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });
    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: { phase: 1, noteId: NOTE_ID, decidedBy: OTHER_USER_ID },
      }),
    );
    expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
      "data-adopt-mode",
    );
    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: null,
      }),
    );
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-adopt-mode",
    );
  });

  it("ほかの参加者から注目の知らせが届いても、付箋に何も出さない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });
    // 入れ替えの途中の RoomDO が配ることがある。
    act(() =>
      socket.simulateServerMessage({
        type: "adoption-focus:updated",
        noteId: NOTE_ID,
      }),
    );
    expect(screen.getByTestId("note-card")).not.toHaveAttribute(
      "data-adoption-focused",
    );
  });

  it("確定の取消を送信し、サーバーの解除を受けてから選び直せる", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),

      decision: { phase: 1, noteId: NOTE_ID, decidedBy: USER_ID },
    });
    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    expect(socket.sent).toContain(
      JSON.stringify({ type: "decision:clear", noteId: NOTE_ID }),
    );
    expect(
      screen.queryByRole("button", { name: /採用する付箋:/ }),
    ).not.toBeInTheDocument();
    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: null,
      }),
    );
    // 取消後は決定するモードに入り直し、そのまま選び直せる。
    fireEvent.click(screen.getByRole("button", { name: /採用する付箋:/ }));
    expect(socket.sent).toContain(
      JSON.stringify({ type: "note:decide", noteId: NOTE_ID }),
    );
  });

  it("個別候補操作は即時反映し、確定後は通知を出さず盤面の操作で戻せる", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });

    fireEvent.contextMenu(
      within(screen.getByTestId("note-card")).getByRole("button", {
        name: "付箋",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "除外する" }));
    const message = socket.sent
      .map((item) => JSON.parse(item))
      .find((item) => item.type === "note:exclude");
    expect(message).toMatchObject({ type: "note:exclude", noteId: NOTE_ID });
    expect(screen.getByTestId("note-card")).toHaveAttribute(
      "data-excluded",
      "true",
    );
    // 確定までは同じ付箋の操作を止める（フォーカスを保つため disabled にはしない）。
    expect(screen.getByRole("button", { name: /^除外を戻す/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(
      screen.queryByRole("button", { name: /採用する付箋:/ }),
    ).not.toBeInTheDocument();
    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        operationId: message.operationId,
        note: protocolNote({
          excluded: true,
          exclusionOperationId: message.operationId,
        }),
      }),
    );
    for (const mock of Object.values(notifyMocks))
      expect(mock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^除外を戻す/ }));
    expect(socket.sent.map((item) => JSON.parse(item))).toContainEqual(
      expect.objectContaining({ type: "note:restore", noteId: NOTE_ID }),
    );
  });

  it("候補操作の拒否では最新位置を保持し、成功通知を出さない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5),
    });

    fireEvent.click(screen.getByRole("button", { name: /^除外する/ }));
    const message = socket.sent
      .map((item) => JSON.parse(item))
      .find((item) => item.type === "note:exclude");
    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: protocolNote({ x: 300, y: 350 }),
      }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "採用確定後は変更できません。",
        operationId: message.operationId,
      }),
    );
    expect(screen.getByTestId("note-card")).not.toHaveAttribute(
      "data-excluded",
    );
    expect(screen.getByTestId(`board-note-${NOTE_ID}`)).toHaveStyle({
      left: "300px",
      top: "350px",
    });
  });

  it("結果ステップの参加者は候補外を復帰できる", () => {
    connectWithSnapshot([protocolNote({ excluded: true })], {
      phase: buildPhaseStep(5),
    });

    expect(screen.getByText("除外済み")).toBeVisible();
    expect(screen.getByRole("button", { name: /^除外を戻す/ })).toBeVisible();
  });

  it.each(["phase-transition", "manual"] as const)(
    "決定ステップで%sの一括除外を受けても通知を出さず、盤面で除外済みと戻す操作を示す",
    (source) => {
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(5),
      });
      act(() =>
        socket.simulateServerMessage({
          type: "note:bulk-excluded",
          operationId: "33333333-3333-4333-8333-333333333333",
          count: 1,
          source,
        }),
      );
      act(() =>
        socket.simulateServerMessage({
          type: "note:updated",
          note: protocolNote({ excluded: true }),
        }),
      );
      for (const mock of Object.values(notifyMocks))
        expect(mock).not.toHaveBeenCalled();
      expect(screen.getByText("除外済み")).toBeVisible();
      expect(screen.getByRole("button", { name: /^除外を戻す/ })).toBeVisible();
    },
  );

  it("note:inserted で付箋が追加される", () => {
    const { socket } = connectWithSnapshot([]);
    act(() =>
      socket.simulateServerMessage({
        type: "note:inserted",
        note: protocolNote({ content: "あとから届いた付箋" }),
      }),
    );
    expect(screen.getByDisplayValue("あとから届いた付箋")).toBeInTheDocument();
  });

  it("保存待ちの後ろに離した付箋は、接続が切れても元の位置へ戻さない", () => {
    const first = protocolNote({ content: "先に動かす", x: 100, y: 100 });
    const second = protocolNote({
      id: TARGET_NOTE_ID,
      content: "後に動かす",
      x: 300,
      y: 100,
    });
    const { socket } = connectWithSnapshot([first, second], {
      phase: buildPhaseStep(2),
    });
    const scroller = screen.getByTestId("board-canvas").parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        right: 600,
        bottom: 600,
        width: 600,
        height: 600,
      }),
    });
    const root = screen.getByTestId("room-board-view-root");
    const drag = (content: string, from: number, to: number) => {
      const card = screen
        .getByDisplayValue(content)
        .closest("[data-testid='note-card']");
      if (!(card instanceof HTMLElement)) throw new Error("付箋がありません");
      const surface = within(card).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: from,
        clientY: 110,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: from + 10,
        clientY: 120,
      });
      fireEvent.pointerMove(root, {
        buttons: 1,
        pointerId: 1,
        clientX: to,
        clientY: 210,
      });
      fireEvent.pointerUp(root, { pointerId: 1, clientX: to, clientY: 210 });
    };
    drag("先に動かす", 110, 160);
    drag("後に動かす", 310, 360);
    const moved = screen.getByTestId(`board-note-${TARGET_NOTE_ID}`).style.left;
    expect(moved).not.toBe("300px");

    act(() => socket.simulateUnexpectedClose());

    expect(screen.getByTestId(`board-note-${TARGET_NOTE_ID}`)).toHaveStyle({
      left: moved,
    });
  });

  it("ほかの人が動かしている途中の付箋は盤面で途中の位置に出て、確定すると確定の位置に移る", async () => {
    const { socket } = connectWithSnapshot([
      protocolNote({
        authorId: OTHER_USER_ID,
        visibility: "shared",
        x: 100,
        y: 100,
        positionRevision: 0,
        visibilityRevision: 0,
      }),
    ]);
    const card = () => screen.getByTestId(`board-note-${NOTE_ID}`);
    expect(card()).toHaveStyle({ left: "100px", top: "100px" });

    act(() =>
      socket.simulateServerMessage({
        type: "notes:move-preview",
        operationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        userId: OTHER_USER_ID,
        phaseRevision: 0,
        sequence: 1,
        leaseMs: 15000,
        positions: [
          {
            noteId: NOTE_ID,
            x: 160,
            y: 130,
            positionRevision: 0,
            visibilityRevision: 0,
          },
        ],
      }),
    );
    // 届いた位置へは、数コマかけてなめらかに着く。
    await waitFor(() =>
      expect(card()).toHaveStyle({ left: "160px", top: "130px" }),
    );

    act(() => {
      socket.simulateServerMessage({
        type: "notes:moved",
        operationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        notes: [
          protocolNote({
            authorId: OTHER_USER_ID,
            visibility: "shared",
            x: 170,
            y: 140,
            positionRevision: 1,
            visibilityRevision: 0,
          }),
        ],
        groups: [],
        groupRevision: 0,
      });
      socket.simulateServerMessage({
        type: "notes:move-ended",
        operationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      });
    });
    await waitFor(() =>
      expect(card()).toHaveStyle({ left: "170px", top: "140px" }),
    );
  });

  it("自動で並べる部屋では、ほかの人が離した付箋を途中の位置から運ばず、すぐ並びの位置に置く", async () => {
    const saved = (x: number, y: number, positionRevision: number) =>
      protocolNote({
        authorId: OTHER_USER_ID,
        visibility: "shared",
        x,
        y,
        positionRevision,
        visibilityRevision: 0,
      });
    const { socket } = connectWithSnapshot([saved(100, 100, 0)], {
      phase: { kind: "free" },
      timer: { status: "idle" },
      boardMode: "free",
      boardFeatures: { pen: true, autoLayout: true },
    });
    const card = () => screen.getByTestId(`board-note-${NOTE_ID}`);
    const operationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    act(() =>
      socket.simulateServerMessage({
        type: "notes:move-preview",
        operationId,
        userId: OTHER_USER_ID,
        phaseRevision: 0,
        sequence: 1,
        leaseMs: 15000,
        positions: [
          {
            noteId: NOTE_ID,
            x: 160,
            y: 130,
            positionRevision: 0,
            visibilityRevision: 0,
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(card()).toHaveStyle({ left: "160px", top: "130px" }),
    );
    // 動かしている間は、並び替えの動きを重ねない。
    expect(card().className).not.toMatch(/mapNote/);

    act(() => {
      socket.simulateServerMessage({
        type: "notes:moved",
        operationId,
        notes: [saved(400, 300, 1)],
        groups: [],
        groupRevision: 0,
      });
      socket.simulateServerMessage({ type: "notes:move-ended", operationId });
    });
    expect(card()).toHaveStyle({ left: "400px", top: "300px" });
    expect(card().className).toMatch(/mapNote/);
  });

  it("移動の確定応答後は選択中でも永続順へ戻る", () => {
    const dragged = protocolNote({
      content: "移動する付箋",
      stackOrder: 1,
      x: 100,
      y: 100,
    });
    const other = protocolNote({
      id: TARGET_NOTE_ID,
      content: "手前の付箋",
      stackOrder: 9,
      x: 120,
      y: 120,
    });
    const { socket } = connectWithSnapshot([dragged, other], {
      phase: buildPhaseStep(2),
    });
    const scroller = screen.getByTestId("board-canvas").parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        right: 600,
        bottom: 600,
        width: 600,
        height: 600,
      }),
    });
    const draggedCard = screen
      .getByDisplayValue("移動する付箋")
      .closest("[data-testid='note-card']");
    if (!(draggedCard instanceof HTMLElement)) {
      throw new Error("移動対象の付箋がありません");
    }
    const surface = within(draggedCard).getByRole("button", { name: "付箋" });
    const root = screen.getByTestId("room-board-view-root");

    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 1,
      clientX: 120,
      clientY: 120,
    });
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 220,
      clientY: 240,
    });
    fireEvent.pointerUp(root, {
      pointerId: 1,
      clientX: 220,
      clientY: 240,
    });

    const move = socket.sent
      .map((payload) => JSON.parse(payload) as Record<string, unknown>)
      .find((message) => message.type === "note:move:commit") as
      | { operationId: string; delta: { x: number; y: number } }
      | undefined;
    expect(move?.delta).not.toEqual({ x: 0, y: 0 });
    if (!move) throw new Error("移動の確定が送られていません");
    expect(
      screen
        .getByDisplayValue("移動する付箋")
        .closest("[data-testid='note-card']")?.parentElement,
    ).toHaveStyle({ zIndex: "2147483647" });

    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: { ...other, content: "無関係な更新" },
      }),
    );
    expect(
      screen
        .getByDisplayValue("移動する付箋")
        .closest("[data-testid='note-card']")?.parentElement,
    ).toHaveStyle({ zIndex: "2147483647" });

    act(() => {
      socket.simulateServerMessage({
        type: "notes:moved",
        operationId: move.operationId,
        groups: [],
        groupRevision: 0,
        notes: [
          {
            ...dragged,
            x: dragged.x + move.delta.x,
            y: dragged.y + move.delta.y,
            stackOrder: 10,
          },
        ],
      });
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: move.operationId,
        status: "accepted",
      });
    });
    expect(
      screen
        .getByDisplayValue("移動する付箋")
        .closest("[data-testid='note-card']")?.parentElement,
    ).toHaveStyle({ zIndex: "10" });

    fireEvent.pointerDown(screen.getByTestId("board-canvas"), { button: 0 });
    expect(
      screen
        .getByDisplayValue("移動する付箋")
        .closest("[data-testid='note-card']")?.parentElement,
    ).toHaveStyle({ zIndex: "10" });
  });

  it("最後のマイ付箋を置く位置で共有し、確定応答後に「次の人へ」を強調する", () => {
    const privateNote = protocolNote({
      visibility: "private",
      content: "公開前のメモ",
    });
    const { socket } = connectWithSnapshot([privateNote], {
      phase: buildPhaseStep(2, 1),
      shareProtocolVersion: 1,
    });
    const done = screen.getByRole("button", { name: "次の人へ" });
    expect(done).not.toHaveAttribute("data-sharing-completion-cue");
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });

    const toolbar = openPrivateNotesToolbar();
    Object.defineProperty(toolbar, "getBoundingClientRect", {
      value: () => ({ left: 600, top: 0, right: 900, bottom: 600 }),
    });
    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 600, clientY: 20 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 605,
      clientY: 25,
    });
    expect(
      within(toolbar).queryByTestId("private-note-placeholder"),
    ).toBeInTheDocument();
    const root = screen.getByTestId("room-board-view-root");
    expect(root).toHaveClass("cursor-grabbing");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 120,
      clientY: 140,
    });
    expect(within(toolbar).queryByRole("button", { name: "付箋" })).toBeNull();
    expect(done).not.toHaveAttribute("data-sharing-completion-cue");
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 140, clientY: 160 });
    expect(root).not.toHaveClass("cursor-grabbing");

    const publish = socket.sent
      .map((payload) => JSON.parse(payload))
      .find((message) => message.type === "note:publish");
    expect(publish).toMatchObject({
      noteId: NOTE_ID,
      x: 140,
      y: 160,
      operationId: expect.any(String),
    });
    expect(done).not.toHaveAttribute("data-sharing-completion-cue");
    act(() =>
      socket.simulateServerMessage({
        type: "note:inserted",
        note: { ...privateNote, visibility: "shared", x: 140, y: 160 },
      }),
    );
    expect(done).not.toHaveAttribute("data-sharing-completion-cue");
    act(() =>
      socket.simulateServerMessage({
        type: "note:share:result",
        status: "committed",
        operationId: publish.operationId,
      }),
    );
    expect(done).toHaveAttribute("data-sharing-completion-cue");
    expect(
      socket.sent.some(
        (message) => JSON.parse(message).type === "note:drag:end",
      ),
    ).toBe(false);
  });

  it("並べ替えたルームで決定の後に共有が続くとき、決めた物が残っていても付箋を出せる", () => {
    const flowSteps: FlowStepItem[] = [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "1-5", phase: 1, kind: "decide" },
      { id: "xs1", phase: 1, kind: "share" },
    ];
    const decided = protocolNote({
      id: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f",
      content: "決めた付箋",
    });
    const { socket } = connectWithSnapshot(
      [protocolNote({ visibility: "private" }), decided],
      {
        phase: {
          kind: "step",
          phase: 1,
          step: 3,
          stepKind: "share",
          stepId: "xs1",
        },
        flowSteps,
        decision: { phase: 1, noteId: decided.id, decidedBy: USER_ID },
        sharing: buildSharingState({
          order: sharingOrder,
          status: "active",
          currentIndex: 0,
          durationMs: 360000,
        }),
        moveProtocolVersion: 1,
        shareProtocolVersion: 1,
      },
    );
    const scroller = screen.getByTestId("board-canvas").parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });
    const handle = within(openPrivateNotesToolbar()).getByRole("button", {
      name: "付箋",
    });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 600, clientY: 20 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 605,
      clientY: 25,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 180,
      clientY: 200,
    });
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 200, clientY: 220 });
    expectSent(socket, { type: "note:publish", noteId: NOTE_ID });
  });

  it("共有の応答を待つ間も、ボードの別の付箋を掴んで動かせる", () => {
    const privateNote = protocolNote({ visibility: "private" });
    const boardNote = protocolNote({
      id: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f",
      content: "ボードの付箋",
      x: 320,
      y: 260,
    });
    const { socket } = connectWithSnapshot([privateNote, boardNote], {
      phase: buildPhaseStep(2, 1),
      moveProtocolVersion: 1,
      shareProtocolVersion: 1,
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });
    const toolbar = openPrivateNotesToolbar();
    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 600, clientY: 20 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 605,
      clientY: 25,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 180,
      clientY: 200,
    });
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 200, clientY: 220 });
    // 共有の結果はまだ返っていない。
    expectSent(socket, { type: "note:publish", noteId: NOTE_ID });

    const surface = within(
      screen.getByTestId(`board-note-${boardNote.id}`),
    ).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, {
      pointerId: 2,
      clientX: 330,
      clientY: 270,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 2,
      clientX: 350,
      clientY: 290,
    });
    expectSent(socket, { type: "note:move:start" });
  });

  it("マイ付箋previewの位置はACKを待たず更新し、pointerup一件で確定する", () => {
    const privateNote = protocolNote({ visibility: "private" });
    const { socket } = connectWithSnapshot([privateNote], {
      phase: buildPhaseStep(2, 1),
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });

    const toolbar = openPrivateNotesToolbar();
    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 600, clientY: 20 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 605,
      clientY: 25,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 100,
      clientY: 120,
    });

    expect(
      socket.sent.some(
        (message) => JSON.parse(message).type === "note:publish",
      ),
    ).toBe(false);

    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 180,
      clientY: 200,
    });
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 200, clientY: 220 });

    expectSent(socket, {
      type: "note:publish",
      noteId: NOTE_ID,
      x: 200,
      y: 220,
    });
    expect(
      socket.sent.some(
        (message) => JSON.parse(message).type === "note:drag:end",
      ),
    ).toBe(false);
  });

  it("マイ付箋からボードを跨いでマイ付箋へ戻しても公開しない", () => {
    const privateNote = protocolNote({ visibility: "private" });
    const { socket } = connectWithSnapshot([privateNote], {
      phase: buildPhaseStep(2, 1),
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });
    const toolbar = openPrivateNotesToolbar();
    Object.defineProperty(toolbar, "getBoundingClientRect", {
      value: () => ({ left: 600, top: 0, right: 900, bottom: 600 }),
    });

    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 700, clientY: 100 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 705,
      clientY: 105,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 120,
      clientY: 140,
    });

    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 650,
      clientY: 120,
    });
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 650, clientY: 120 });

    expect(
      socket.sent.some((message) =>
        ["note:publish", "note:unpublish", "note:drag:end"].includes(
          JSON.parse(message).type,
        ),
      ),
    ).toBe(false);
    expect(
      within(toolbar).getByRole("button", { name: "付箋" }),
    ).toBeInTheDocument();
  });

  it("マイ付箋からボード→マイ付箋→再びボードへ、一回のドラッグで往復できる", () => {
    const privateNote = protocolNote({ visibility: "private" });
    const { socket } = connectWithSnapshot([privateNote], {
      phase: buildPhaseStep(2, 1),
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });
    const toolbar = openPrivateNotesToolbar();
    Object.defineProperty(toolbar, "getBoundingClientRect", {
      value: () => ({ left: 600, top: 0, right: 900, bottom: 600 }),
    });

    // 1) ツールバーからドラッグ開始
    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 700, clientY: 100 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 705,
      clientY: 105,
    });

    // 2) ボードへ入る → publish
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 120,
      clientY: 140,
    });

    expect(
      socket.sent.some(
        (message) => JSON.parse(message).type === "note:publish",
      ),
    ).toBe(false);

    // 3) ツールバーへ戻す → ドロップ前なのでプレビューだけ
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 650,
      clientY: 120,
    });

    // 4) 再びボードへ入る → 共有状態のままドラッグを再開
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 200,
      clientY: 200,
    });

    // 5) ボード上でドロップ
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 200, clientY: 200 });

    // 境界を往復しても公開・非公開を余分に切り替えないこと
    const publishMessages = socket.sent.filter((message) =>
      message.includes('"type":"note:publish"'),
    );
    expect(publishMessages).toHaveLength(1);

    // unpublish が1回送信されていること
    const unpublishMessages = socket.sent.filter((message) =>
      message.includes('"type":"note:unpublish"'),
    );
    expect(unpublishMessages).toHaveLength(0);

    expectSent(socket, {
      type: "note:publish",
      noteId: NOTE_ID,
      x: 200,
      y: 200,
    });
  });

  it("ボード外でpointercancelされたマイ付箋は公開せず、後続イベントも無視する", () => {
    const privateNote = protocolNote({ visibility: "private" });
    const { socket } = connectWithSnapshot([privateNote]);
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 500, bottom: 400 }),
    });

    const toolbar = openPrivateNotesToolbar();
    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 600, clientY: 20 });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 605,
      clientY: 25,
    });
    fireEvent.pointerCancel(root, { pointerId: 1, clientX: 600, clientY: 20 });
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 100,
      clientY: 120,
    });

    expect(socket.sent).not.toContainEqual(
      expect.stringContaining('"type":"note:publish"'),
    );
  });

  it("自分の共有付箋をマイ付箋領域へドラッグしても非公開に戻さず、そのままボード上で移動を確定する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2, 1),
    });
    const toolbar = openPrivateNotesToolbar();
    Object.defineProperty(toolbar, "getBoundingClientRect", {
      value: () => ({ left: 600, top: 0, right: 900, bottom: 600 }),
    });

    const canvas = screen.getByTestId("board-canvas");
    const note = within(canvas).getByTestId("note-card");
    const surface = within(note).getByRole("button", {
      name: "付箋",
      hidden: true,
    });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 1,
      clientX: 110,
      clientY: 110,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 620,
      clientY: 120,
    });

    expect(
      within(toolbar).queryByTestId("private-note-placeholder"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("private-note-drag-preview"),
    ).not.toBeInTheDocument();
    expect(within(canvas).getByTestId("note-card")).toBeInTheDocument();

    fireEvent.pointerUp(root, { pointerId: 1, clientX: 620, clientY: 120 });

    const types = socket.sent.map(
      (raw) => (JSON.parse(raw) as { type: string }).type,
    );
    expect(types).not.toContain("note:unpublish");
    expect(types).not.toContain("note:move:cancel");
    expect(types).toContain("note:move:commit");
  });

  it("共有付箋のドラッグ中に scroller から抜けてマイ付箋領域上で離しても移動を確定し、次の付箋のドラッグを開始できる", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({ id: NOTE_ID, content: "最初に動かす付箋" }),
        protocolNote({
          id: TARGET_NOTE_ID,
          content: "次に動かす付箋",
          x: 340,
        }),
      ],
      { phase: buildPhaseStep(2, 1) },
    );
    const toolbar = openPrivateNotesToolbar();
    Object.defineProperty(toolbar, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        left: 600,
        top: 0,
        right: 900,
        bottom: 600,
        width: 300,
        height: 600,
      }),
    });
    const scroller = screen.getByTestId("board-scroller");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        right: 500,
        bottom: 400,
        width: 500,
        height: 400,
      }),
    });
    const root = screen.getByTestId("room-board-view-root");
    const firstCard = within(screen.getByTestId("board-canvas"))
      .getAllByTestId("note-card")
      .find((card) => card.dataset.noteId === NOTE_ID);
    if (!firstCard) throw new Error("最初の付箋がありません");

    const firstSurface = within(firstCard).getByRole("button", {
      name: "付箋",
    });
    fireEvent.pointerDown(firstSurface, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(firstSurface, {
      buttons: 1,
      pointerId: 1,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.pointerLeave(scroller, {
      pointerId: 1,
      clientX: 650,
      clientY: 120,
    });
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 650,
      clientY: 120,
    });
    fireEvent.pointerUp(root, {
      pointerId: 1,
      clientX: 650,
      clientY: 120,
    });

    const sent = socket.sent.map((payload) => JSON.parse(payload)) as Array<{
      type?: string;
      operationId?: string;
    }>;
    const commitMessage = sent.find(
      (message) => message.type === "note:move:commit",
    );
    expect(commitMessage).toBeDefined();
    expect(sent.map((message) => message.type)).not.toContain("note:unpublish");

    act(() =>
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: commitMessage?.operationId ?? "",
        status: "accepted",
      }),
    );

    const secondCard = within(screen.getByTestId("board-canvas"))
      .getAllByTestId("note-card")
      .find((card) => card.dataset.noteId === TARGET_NOTE_ID);
    if (!secondCard) throw new Error("次の付箋がありません");
    const secondSurface = within(secondCard).getByRole("button", {
      name: "付箋",
    });
    fireEvent.pointerDown(secondSurface, {
      pointerId: 2,
      clientX: 350,
      clientY: 100,
    });
    fireEvent.pointerMove(secondSurface, {
      buttons: 1,
      pointerId: 2,
      clientX: 360,
      clientY: 110,
    });

    const dragStarts = socket.sent
      .map(
        (payload) =>
          JSON.parse(payload) as {
            type?: string;
            targets?: Array<{ noteId: string }>;
          },
      )
      .filter((message) => message.type === "note:move:start");
    expect(dragStarts.map(({ targets }) => targets?.[0]?.noteId)).toEqual([
      NOTE_ID,
      TARGET_NOTE_ID,
    ]);
  });

  it("マイ付箋を並べ替えた後に新しいマイ付箋が追加されても、既存の表示順と末尾追加を維持する", () => {
    connectWithSnapshot(
      [
        protocolNote({
          id: TARGET_NOTE_ID,
          content: "マイ付箋1",
          visibility: "private",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
        protocolNote({
          id: STICKER_ID,
          content: "マイ付箋2",
          visibility: "private",
          createdAt: "2026-01-02T00:00:00.000Z",
        }),
        protocolNote({
          id: THIRD_PRIVATE_NOTE_ID,
          content: "マイ付箋3",
          visibility: "private",
          createdAt: "2026-01-03T00:00:00.000Z",
        }),
      ],
      { phase: buildPhaseStep(2, 1) },
    );
    const toolbar = openPrivateNotesToolbar();
    mockPrivateToolbarLayout(toolbar);

    const thirdCard = within(toolbar)
      .getAllByTestId("note-card")
      .find((card) => card.dataset.noteId === THIRD_PRIVATE_NOTE_ID);
    if (!thirdCard) throw new Error("3枚目のマイ付箋がありません");
    const surface = within(thirdCard).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 750,
      clientY: 480,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 1,
      clientX: 750,
      clientY: 465,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 750,
      clientY: 250,
    });
    fireEvent.pointerUp(root, {
      pointerId: 1,
      clientX: 750,
      clientY: 250,
    });

    act(() =>
      FakeWebSocket.instances.at(-1)?.simulateServerMessage({
        type: "note:inserted",
        note: protocolNote({
          id: NEW_PRIVATE_NOTE_ID,
          content: "新しいマイ付箋",
          visibility: "private",
          createdAt: "2026-01-05T00:00:00.000Z",
        }),
      }),
    );

    expect(privateNoteIds(toolbar)).toEqual([
      TARGET_NOTE_ID,
      THIRD_PRIVATE_NOTE_ID,
      STICKER_ID,
      NEW_PRIVATE_NOTE_ID,
    ]);
  });

  it("他メンバーの付箋をマイ付箋領域へドラッグしても非公開に戻せない", () => {
    const { socket } = connectWithSnapshot(
      [protocolNote({ authorId: OTHER_USER_ID })],
      { phase: buildPhaseStep(2, 1) },
    );
    const toolbar = openPrivateNotesToolbar();
    Object.defineProperty(toolbar, "getBoundingClientRect", {
      value: () => ({ left: 600, top: 0, right: 900, bottom: 600 }),
    });

    const note = screen.getByTestId("note-card");
    const surface = within(note).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 1,
      clientX: 110,
      clientY: 110,
    });
    expect(toolbar).not.toHaveAttribute("data-return-drop-target");
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 620,
      clientY: 120,
    });

    expect(socket.sent).not.toContainEqual(
      expect.stringContaining('"type":"note:unpublish"'),
    );
  });

  it("note:updated で本文が置き換わる", () => {
    const { socket } = connectWithSnapshot([protocolNote()]);
    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: protocolNote({ content: "更新後の本文" }),
      }),
    );
    expect(screen.getByDisplayValue("更新後の本文")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("最初の付箋")).not.toBeInTheDocument();
  });

  it("note:deleted で付箋が消える", () => {
    const { socket } = connectWithSnapshot([protocolNote()]);
    act(() =>
      socket.simulateServerMessage({ type: "note:deleted", noteId: NOTE_ID }),
    );
    expect(screen.queryByDisplayValue("最初の付箋")).not.toBeInTheDocument();
  });

  it("error メッセージはクラッシュせず警告ログに残る", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { socket } = connectWithSnapshot([]);
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
      }),
    );
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).toHaveBeenCalledWith(
      expect.stringContaining("forbidden"),
    );
  });
});

describe("接続状態 → 画面反映", () => {
  it("接続確立前は接続中の表示になる（loading）", () => {
    renderBoard({ open: false });

    expect(screen.getByTestId("board-connection-status")).toHaveTextContent(
      "接続中",
    );
  });

  it("接続が確立するとインジケータが消える（success）", () => {
    connectWithSnapshot();

    expect(
      screen.queryByTestId("board-connection-status"),
    ).not.toBeInTheDocument();
  });

  it("予期しない切断で再接続中の表示になる（error）", () => {
    const { socket } = connectWithSnapshot([]);

    act(() => socket.simulateUnexpectedClose());

    expect(screen.getByTestId("board-connection-status")).toHaveTextContent(
      "再接続",
    );
  });

  it("解散による WS close で理由を通知して /home へ router.replace する", () => {
    const { socket } = connectWithSnapshot([]);
    act(() => socket.simulateDisbandedClose());
    expect(notifyMocks.roomDisbanded).not.toHaveBeenCalled();
    expect(navigationMocks.replace).toHaveBeenCalledWith("/home");
    // 再接続メッセージは出さない
    expect(screen.queryByText(/再接続/)).not.toBeInTheDocument();
  });
});

describe("ユーザー操作 → プロトコルメッセージ送信", () => {
  it("入力欄で確定した本文をnote:createへ送り、応答後に付箋として表示する", () => {
    const { socket } = connectWithSnapshot([]);
    const content = "本文を入力してから追加する";
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });

    composer.focus();
    fireEvent.change(composer, { target: { value: content } });
    fireEvent.keyDown(composer, { key: "Enter" });

    const create = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:create");
    expect(create).toEqual(
      expect.objectContaining({
        type: "note:create",
        operationId: expect.any(String),
        content,
      }),
    );
    expect(screen.queryAllByTestId("note-card")).toHaveLength(0);

    act(() =>
      socket.simulateServerMessage({
        type: "note:inserted",
        operationId: create.operationId,
        note: protocolNote({ content, visibility: "private" }),
      }),
    );

    expect(screen.getAllByTestId("note-card")).toHaveLength(1);
    expect(screen.getByText(content)).toBeInTheDocument();
    expect(composer).toHaveValue("");
    expect(composer).toHaveFocus();
  });

  it("入力欄の本文で note:create が送信される（楽観挿入はしない）", () => {
    const { socket } = connectWithSnapshot([]);

    submitPrivateNote("最初の追加本文");

    expectSent(socket, {
      type: "note:create",
      operationId: expect.any(String),
      content: "最初の追加本文",
    });
    // 確定（note:inserted）が届くまでは描画されない。
    expect(screen.queryAllByTestId("note-card")).toHaveLength(0);
  });

  it("相関した応答後も同じ入力欄から続けて付箋を追加できる", () => {
    const { socket } = connectWithSnapshot([]);
    const composer = submitPrivateNote("1枚目の本文");
    let creates = socket.sent
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === "note:create");
    expect(creates).toHaveLength(1);
    expect(creates[0]).toEqual(
      expect.objectContaining({ content: "1枚目の本文" }),
    );
    expect(composer).toBeEnabled();
    expect(composer).toHaveValue("");
    act(() =>
      socket.simulateServerMessage({
        type: "note:inserted",
        operationId: creates[0].operationId,
        note: protocolNote({ content: "1枚目の本文", visibility: "private" }),
      }),
    );
    expect(composer).toHaveValue("");
    expect(composer).toHaveFocus();

    fireEvent.change(composer, { target: { value: "2枚目の本文" } });
    fireEvent.keyDown(composer, { key: "Enter" });
    creates = socket.sent
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === "note:create");
    expect(creates).toHaveLength(2);
    expect(creates[1]).toEqual(
      expect.objectContaining({ content: "2枚目の本文" }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "note:inserted",
        operationId: creates[1].operationId,
        note: protocolNote({
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          content: "2枚目の本文",
          visibility: "private",
        }),
      }),
    );
    expect(composer).toHaveValue("");
    expect(composer).toHaveFocus();
    expect(screen.getAllByTestId("note-card")).toHaveLength(2);
  });

  it("相関応答に未対応の接続では追加を送らない", () => {
    const { socket } = connectWithSnapshot([], {
      noteCreateProtocolVersion: null,
    });
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual(
      expect.objectContaining({ type: "note:create" }),
    );
    expect(screen.queryByRole("textbox", { name: "付箋を書く" })).toBeNull();
  });

  it("前の本文の保存確認が遅れても次の本文を書けて、古い配信で下書きを失わない", () => {
    const originalNote = protocolNote({ visibility: "private" });
    const { socket } = connectWithSnapshot([originalNote]);
    const surface = screen.getByRole("button", { name: "付箋" });
    surface.focus();
    fireEvent.keyDown(surface, { key: "Enter" });
    fireEvent.keyDown(surface, { key: "Enter" });
    const originalEditor = screen.getByDisplayValue("最初の付箋");
    originalEditor.focus();
    fireEvent.change(originalEditor, {
      target: { value: "保存確認を待つ文章" },
    });
    fireEvent.keyDown(originalEditor, { key: "Enter", ctrlKey: true });
    const create = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:create");
    expect(create).toEqual(
      expect.objectContaining({ operationId: expect.any(String) }),
    );
    const save = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:update-content");
    expect(save).toEqual(
      expect.objectContaining({
        noteId: NOTE_ID,
        content: "保存確認を待つ文章",
      }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "note:inserted",
        operationId: create.operationId,
        note: protocolNote({
          id: NEW_PRIVATE_NOTE_ID,
          content: "",
          visibility: "private",
        }),
      }),
    );
    const newNoteCard = screen
      .getByTestId("private-notes-list")
      .querySelector<HTMLElement>(`[data-note-id="${NEW_PRIVATE_NOTE_ID}"]`);
    expect(newNoteCard).not.toBeNull();
    const newEditor = within(newNoteCard as HTMLElement).getByRole("textbox");
    expect(newEditor).toHaveFocus();
    fireEvent.change(newEditor, { target: { value: "次の文章" } });
    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: originalNote,
      }),
    );
    expect(screen.getByDisplayValue("保存確認を待つ文章")).toBeInTheDocument();
    expect(screen.getByDisplayValue("次の文章")).toHaveFocus();
    expect(screen.queryByText("保存確認待ち")).not.toBeInTheDocument();
  });

  it("相関した作成拒否は理由を通知し、入力した本文を保持する", () => {
    const { socket } = connectWithSnapshot([
      protocolNote({ visibility: "private", content: "残したい文章" }),
    ]);
    const composer = submitPrivateNote("新しく書いた本文");
    const create = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:create");
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        operationId: create.operationId,
        code: "forbidden",
        message: "この工程では付箋を追加できません。",
      }),
    );
    expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
      "この工程では付箋を追加できません。",
    );
    expect(screen.getByDisplayValue("残したい文章")).toBeInTheDocument();
    expect(composer).toHaveValue("新しく書いた本文");
    expect(screen.getAllByTestId("note-card")).toHaveLength(1);
    expect(composer).toBeEnabled();
  });

  it("「イチオシ！」シールを付箋へドロップすると、操作IDつき座標投票が送信される", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(4),
    });

    dropPaletteSticker("subjective");

    expect(JSON.parse(socket.sent.at(-1) ?? "{}")).toEqual(
      expect.objectContaining({
        type: "note:vote-sticker:add",
        noteId: NOTE_ID,
        kind: "subjective",
        stickerId: expect.any(String),
        x: 0.25,
        y: 0.5,
        operationId: expect.any(String),
      }),
    );
  });

  it("「いいね」シールを付箋へドロップすると、操作IDつき座標投票が送信される", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(4),
    });

    dropPaletteSticker("objective");

    expect(JSON.parse(socket.sent.at(-1) ?? "{}")).toEqual(
      expect.objectContaining({
        type: "note:vote-sticker:add",
        noteId: NOTE_ID,
        kind: "objective",
        stickerId: expect.any(String),
        x: 0.25,
        y: 0.5,
        operationId: expect.any(String),
      }),
    );
  });

  it("「いいね」シールはサーバー応答前でも残数までしか送信しない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(4),
    });
    dropPaletteSticker("objective");
    dropPaletteSticker("objective");
    dropPaletteSticker("objective");
    dropPaletteSticker("objective");

    expect(
      socket.sent.filter(
        (message) => JSON.parse(message).type === "note:vote-sticker:add",
      ),
    ).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り0票" }),
    ).toBeDisabled();
  });

  it("使い切った「需要ありそう」のタイルを押すと、自分の票を1票だけ取り消し、残票を1つ戻す", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { votedByMe: true, ownCount: 1 },
            objective: { votedByMe: true, ownCount: 3 },
          },
        }),
      ],
      { phase: buildPhaseStep(4) },
    );

    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り0票" }),
    );

    const removals = socket.sent
      .map((message) => JSON.parse(message))
      .filter((message) => message.type === "note:vote-remove");
    expect(removals).toEqual([
      expect.objectContaining({ noteId: NOTE_ID, kind: "objective" }),
    ]);
    expect(
      socket.sent.some(
        (message) => JSON.parse(message).type === "note:vote-reset",
      ),
    ).toBe(false);
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り1票" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り0票" }),
    ).toBeInTheDocument();
  });

  it("「いいね」シール更新のサーバー反映で、保留中の自分の「イチオシ！」シールを外さない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(4),
    });

    dropPaletteSticker("subjective");
    dropPaletteSticker("objective");

    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        note: protocolNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 1, votedByMe: true, ownCount: 1 },
          },
        }),
      }),
    );

    expect(
      screen.getByRole("img", { name: "「イチオシ！」シール 1票" }),
    ).toHaveAttribute("data-state", "pending");
  });

  it("自分の「いいね」シールを1票取り消すと note:vote-remove が送信される", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 2, votedByMe: true, ownCount: 2 },
          },
        }),
      ],
      {
        phase: buildPhaseStep(4),
      },
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "「いいね」シール 2票のうち1票を取り消す",
      }),
    );

    expect(JSON.parse(socket.sent.at(-1) ?? "{}")).toEqual(
      expect.objectContaining({
        type: "note:vote-remove",
        noteId: NOTE_ID,
        kind: "objective",
        operationId: expect.any(String),
      }),
    );
  });

  it("付箋上の個別シールをクリックすると stickerId 指定の削除が送信される", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 1, votedByMe: true, ownCount: 1 },
          },
          dotVoteStickers: [
            { id: STICKER_ID, kind: "objective", x: 0.25, y: 0.5 },
          ],
        }),
      ],
      { phase: buildPhaseStep(4) },
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      }),
    );

    expect(JSON.parse(socket.sent.at(-1) ?? "{}")).toEqual(
      expect.objectContaining({
        type: "note:vote-sticker:remove",
        stickerId: STICKER_ID,
        operationId: expect.any(String),
      }),
    );
  });

  it("自分のシールをパレットへ戻すと削除を送り、確定後に残票が戻る", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 1, votedByMe: true, ownCount: 1 },
          },
          dotVoteStickers: [
            { id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 },
          ],
        }),
      ],
      { phase: buildPhaseStep(4) },
    );
    const sticker = screen.getByRole("button", {
      name: "「いいね」シール 1票を取り消す",
    });
    const palette = screen.getByRole("region", { name: "投票パレット" });
    const root = screen.getByTestId("room-board-view-root");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => palette,
    });

    fireEvent.pointerDown(sticker, {
      pointerId: 21,
      clientX: 140,
      clientY: 145,
    });
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 21,
      clientX: 320,
      clientY: 700,
    });
    fireEvent.pointerUp(root, {
      pointerId: 21,
      clientX: 320,
      clientY: 700,
    });

    const removeMessage = JSON.parse(socket.sent.at(-1) ?? "{}");
    expect(removeMessage).toEqual(
      expect.objectContaining({
        type: "note:vote-sticker:remove",
        stickerId: STICKER_ID,
        operationId: expect.any(String),
      }),
    );
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
    ).toBeEnabled();

    act(() =>
      socket.simulateServerMessage({
        type: "note:updated",
        operationId: removeMessage.operationId,
        note: protocolNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 0, votedByMe: false, ownCount: 0 },
          },
          dotVoteStickers: [],
        }),
      }),
    );

    expect(
      screen.queryByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
    ).toBeEnabled();
  });

  it("投票中は付箋上のシールを別の付箋へドラッグすると移動が送信される", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 1, votedByMe: true, ownCount: 1 },
          },
          dotVoteStickers: [
            { id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 },
          ],
        }),
        protocolNote({
          id: TARGET_NOTE_ID,
          content: "移動先の付箋",
          x: 400,
        }),
      ],
      { phase: buildPhaseStep(4) },
    );
    const [, target] = screen.getAllByTestId("note-card");
    if (!target) throw new Error("移動先の付箋が見つかりません");
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
      x: 400,
      y: 100,
      top: 100,
      right: 600,
      bottom: 250,
      left: 400,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => target,
    });

    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      }),
      { pointerId: 12, clientX: 140, clientY: 145 },
    );
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 12,
      clientX: 450,
      clientY: 175,
    });
    fireEvent.pointerUp(root, {
      pointerId: 12,
      clientX: 450,
      clientY: 175,
    });

    expect(JSON.parse(socket.sent.at(-1) ?? "{}")).toEqual(
      expect.objectContaining({
        type: "note:vote-sticker:move",
        stickerId: STICKER_ID,
        noteId: TARGET_NOTE_ID,
        x: 0.25,
        y: 0.5,
        operationId: expect.any(String),
      }),
    );
  });

  it("操作IDつきエラーを受けると楽観的なシールを戻し、失敗理由を表示する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(4),
    });

    dropPaletteSticker("subjective");
    const operationId = JSON.parse(socket.sent.at(-1) ?? "{}").operationId;

    expect(
      screen.getByRole("img", { name: "「イチオシ！」シール 1票" }),
    ).toBeInTheDocument();

    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "この投票は受け付けられません。",
        operationId,
      }),
    );

    expect(
      screen.queryByRole("img", { name: "「イチオシ！」シール 1票" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    ).toBeEnabled();
    expect(
      screen
        .getAllByRole("status")
        .some((status) =>
          status.textContent?.includes("この投票は受け付けられません。"),
        ),
    ).toBe(true);
    expect(screen.queryByTestId("board-failure-notice")).toBeNull();
  });

  it("アンマウントで WebSocket を閉じる", () => {
    const { view, socket } = connectWithSnapshot([]);
    view.unmount();
    expect(socket.readyState).toBe(3);
  });

  // room-client.send() は未openだとメッセージを黙って破棄するため、
  // 未接続中は操作自体を無効化し「送ったつもりが届かない」を防ぐ。
  it("接続確立前は本文入力欄を利用できず、何も送信されない", () => {
    const { socket } = renderBoard({ open: false });

    const composer = screen.queryByRole("textbox", { name: "付箋を書く" });
    if (composer) expect(composer).toBeDisabled();

    expect(socket.sent).toHaveLength(0);
  });

  it("回線が切れても書く欄と書きかけの文を残し、送る所だけ止める", () => {
    const { socket } = connectWithSnapshot([]);
    const composer = screen.getByRole("textbox", { name: "付箋を書く" });
    fireEvent.change(composer, { target: { value: "切れる前" } });

    act(() => socket.simulateUnexpectedClose());
    expect(screen.getByRole("textbox", { name: "付箋を書く" })).toBe(composer);
    fireEvent.change(composer, { target: { value: "切れる前から続き" } });
    fireEvent.keyDown(composer, { key: "Enter" });

    expect(composer).toHaveValue("切れる前から続き");
    expect(socket.sent).toHaveLength(0);
  });

  describe("フリーボードで付箋を直している間に回線が切れる", () => {
    const free = { kind: "free" } as const;
    const note = protocolNote({ content: "元の文" });
    const field = () =>
      within(screen.getByTestId("note-card")).getByRole("textbox");
    function startEditing() {
      const { socket } = connectWithSnapshot([note], { phase: free });
      const surface = within(screen.getByTestId("note-card")).getByRole(
        "button",
        { name: "付箋" },
      );
      fireEvent.pointerDown(surface, { pointerId: 1, button: 0, buttons: 1 });
      fireEvent.pointerUp(surface, { pointerId: 1 });
      return socket;
    }
    const type = (value: string) =>
      fireEvent.change(field(), { target: { value } });
    function drop(socket: FakeWebSocket) {
      vi.useFakeTimers();
      act(() => socket.simulateUnexpectedClose());
    }
    const snapshot = (
      notes: ProtocolNote[],
      at: { phase: RoomPhase; phaseRevision: number },
    ) => ({
      type: "snapshot",
      moveProtocolVersion: 1,
      noteCreateProtocolVersion: 1,
      notes,
      members: [],
      ...at,
      sharing: null,
      decision: null,
      outcomePublished: false,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: Date.now(),
    });
    async function reconnect(
      socket: FakeWebSocket,
      notes: ProtocolNote[],
      at: { phase: RoomPhase; phaseRevision: number } = {
        phase: free,
        phaseRevision: 0,
      },
    ) {
      act(() => vi.advanceTimersByTime(10_000));
      const again = FakeWebSocket.instances.at(-1);
      if (!again || again === socket) throw new Error("つなぎ直していません");
      act(() => again.simulateOpen());
      await act(async () => again.simulateServerMessage(snapshot(notes, at)));
      return again.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:update-content");
    }
    afterEach(() => vi.useRealTimers());

    it("打った文を付箋に残し、つなぎ直したら送る", async () => {
      const socket = startEditing();
      type("打ち直した文");
      drop(socket);
      expect(field()).toHaveValue("打ち直した文");
      expect(await reconnect(socket, [note])).toMatchObject([
        { noteId: note.id, content: "打ち直した文" },
      ]);
    });

    it("打ちかけのまま次のステップへ進んだ後で切れても、送らず、知らせも出さない", async () => {
      const socket = startEditing();
      type("打ちかけ");
      const next = { phase: buildPhaseStep(4), phaseRevision: 1 };
      await act(async () =>
        socket.simulateServerMessage(snapshot([note], next)),
      );
      drop(socket);
      expect(await reconnect(socket, [note], next)).toEqual([]);
      expect(screen.queryByText("未反映の文章")).toBeNull();
    });

    it.each(["Escape で取り消した", "ほかの人が決めて編集が閉じた"])(
      "%s文は、後で切れても送らない",
      async (ending) => {
        const socket = startEditing();
        const theirs = { ...note, content: "ほかの人の文", contentRevision: 1 };
        if (ending === "Escape で取り消した") {
          fireEvent.keyDown(field(), { key: "F2" });
          act(() =>
            socket.simulateServerMessage({
              type: "note:updated",
              note: theirs,
            }),
          );
          type("打ちかけ");
          fireEvent.keyDown(field(), { key: "Escape" });
        } else {
          type("打ちかけ");
          for (const decision of [
            { phase: 3, noteId: note.id, decidedBy: USER_ID },
            null,
          ])
            act(() =>
              socket.simulateServerMessage({
                type: "decision:updated",
                decision,
              }),
            );
          act(() =>
            socket.simulateServerMessage({
              type: "note:updated",
              note: theirs,
            }),
          );
        }
        expect(field()).toHaveValue("ほかの人の文");
        drop(socket);
        expect(await reconnect(socket, [theirs])).toEqual([]);
        expect(field()).toHaveValue("ほかの人の文");
        expect(screen.queryByText("未反映の文章")).toBeNull();
      },
    );
  });

  describe.each([
    { board: "フリーボード", phase: { kind: "free" } as const },
    { board: "個人の書くステップ", phase: buildPhaseStep(1) },
  ])("送った直後に回線が切れる（$board）", ({ phase }) => {
    const visibility = phase.kind === "free" ? "shared" : "private";
    const composer = () => screen.getByRole("textbox", { name: "付箋を書く" });
    // 送って返事の前に切れ、次の文を書いている間につながり直す。
    function reconnect(saved: ProtocolNote[], next: string) {
      const before = protocolNote({ visibility, content: "同じ文" });
      const { socket } = connectWithSnapshot([before], { phase });
      fireEvent.change(composer(), { target: { value: "同じ文" } });
      fireEvent.keyDown(composer(), { key: "Enter" });
      expect(composer()).toHaveValue("");
      vi.useFakeTimers();
      act(() => socket.simulateUnexpectedClose());
      if (next) fireEvent.change(composer(), { target: { value: next } });
      act(() => vi.advanceTimersByTime(10_000));
      const again = FakeWebSocket.instances.at(-1);
      if (!again || again === socket) throw new Error("つなぎ直していません");
      act(() => again.simulateOpen());
      act(() =>
        again.simulateServerMessage({
          type: "snapshot",
          moveProtocolVersion: 1,
          noteCreateProtocolVersion: 1,
          phaseRevision: 0,
          notes: [before, ...saved],
          members: [],
          phase,
          sharing: null,
          decision: null,
          outcomePublished: false,
          carryovers: [],
          completedVoterIds: [],
          timer: { status: "idle" },
          serverNow: Date.now(),
        }),
      );
    }
    afterEach(() => vi.useRealTimers());

    it("付箋ができていたら、文を欄に戻さない", () => {
      reconnect(
        [protocolNote({ id: TARGET_NOTE_ID, visibility, content: "同じ文" })],
        "",
      );
      expect(composer()).toHaveValue("");
    });

    it("付箋ができていたら、次に書いている文だけを残す", () => {
      reconnect(
        [protocolNote({ id: TARGET_NOTE_ID, visibility, content: "同じ文" })],
        "次の文",
      );
      expect(composer()).toHaveValue("次の文");
    });

    it("付箋ができていなければ、次に書いている文も送った文も失わない", () => {
      reconnect([], "次の文");
      expect(composer()).toHaveValue("同じ文\n次の文");
    });
  });

  it("共有付箋のドラッグ中に切断したらローカルの pointer capture も解除する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2, 1),
    });
    const scroller = screen.getByTestId("board-scroller");
    const releasePointerCapture = vi.fn();
    Object.defineProperty(scroller, "releasePointerCapture", {
      configurable: true,
      value: releasePointerCapture,
    });
    const surface = within(screen.getByTestId("board-canvas")).getByRole(
      "button",
      { name: "付箋" },
    );

    fireEvent.pointerDown(surface, {
      pointerId: 7,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 7,
      clientX: 110,
      clientY: 110,
    });
    expect(socket.sent.map((raw) => JSON.parse(raw))).toContainEqual(
      expect.objectContaining({
        type: "note:move:start",
        targets: [expect.objectContaining({ noteId: NOTE_ID })],
      }),
    );

    act(() => socket.simulateUnexpectedClose());

    expect(releasePointerCapture).toHaveBeenCalledWith(7);
  });

  it("時間切れ後は確認を経て現在版のphase:nextを送る", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1),
      timer: { status: "ended", durationMs: 300000 },
    });
    advancePhase();
    expectSent(socket, {
      type: "phase:next",
      expectedPhase: buildPhaseStep(1),
      expectedRevision: 0,
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

it.each([false, true])(
  "未保存の個人付箋の共有は最新本文のACKまで待ち、二重dropでも一度だけ共有する（ACKと同時に発表交代:%s）",
  (turnChanged) => {
    const { socket } = connectWithSnapshot(
      [protocolNote({ visibility: "private" })],
      { phase: buildPhaseStep(2) },
    );
    const toolbar = openPrivateNotesToolbar();
    const surface = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 610,
      clientY: 110,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 610, clientY: 110 });
    fireEvent.keyDown(surface, { key: "Enter" });
    const editor = screen.getByDisplayValue("最初の付箋");
    fireEvent.change(editor, { target: { value: "共有前に保存する最新本文" } });
    fireEvent.blur(editor);
    const request = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:update-content");
    const scroller = screen.getByTestId("board-canvas").parentElement;
    if (!scroller) throw new Error("scroller missing");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => new DOMRect(0, 0, 500, 400),
    });
    mockPrivateToolbarLayout(toolbar);
    const root = screen.getByTestId("room-board-view-root");
    function drop() {
      const surface = within(toolbar).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(surface, {
        pointerId: 2,
        clientX: 650,
        clientY: 120,
      });
      fireEvent.pointerMove(surface, {
        pointerId: 2,
        buttons: 1,
        clientX: 655,
        clientY: 125,
      });
      fireEvent.pointerMove(root, {
        pointerId: 2,
        buttons: 1,
        clientX: 140,
        clientY: 160,
      });
      fireEvent.pointerUp(root, { pointerId: 2, clientX: 140, clientY: 160 });
    }
    drop();
    drop();
    const publishes = () =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:publish");
    expect(publishes()).toHaveLength(0);
    expect(
      screen
        .getAllByRole("status")
        .some((status) =>
          status.textContent?.includes("本文の保存を確認してから共有します"),
        ),
    ).toBe(true);
    act(() => {
      if (turnChanged)
        socket.simulateServerMessage({
          type: "sharing:updated",
          sharing: buildSharingState({
            order: sharingOrder,
            status: "active",
            currentIndex: 1,
            results: ["done"],
          }),
          timer: { status: "idle" },
          serverNow: Date.now(),
        });
      socket.simulateServerMessage({
        type: "note:content-saved",
        operationId: request.operationId,
        noteId: NOTE_ID,
        contentRevision: 1,
      });
    });
    expect(publishes()).toHaveLength(turnChanged ? 0 : 1);
    expect(
      screen.queryByText("本文の保存を確認してから共有します…"),
    ).not.toBeInTheDocument();
    if (!turnChanged)
      expect(publishes()[0]).toMatchObject({
        noteId: NOTE_ID,
        x: expect.any(Number),
        y: expect.any(Number),
      });
  },
);

describe("保存待ちを伴わない工程進行", () => {
  it("進行送信中は二重送信を防ぎ、工程が進んだら送信中を解除する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(1),
      timer: { status: "ended", durationMs: 300000 },
    });
    const next = screen.getByRole("button", { name: "次のステップへ" });
    advancePhase();
    fireEvent.click(next);
    const transitions = () =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((m) => m.type === "phase:next");
    expect(transitions()).toHaveLength(1);
    expect(next).toBeDisabled();
    act(() =>
      socket.simulateServerMessage({
        type: "timer:updated",
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(2),
        phaseRevision: 1,
        timer: { status: "idle" },
      }),
    );
    expect(
      screen.getByRole("button", { name: /現在地：.*課題整理・課題共有/ }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeEnabled();
    expect(screen.getByTestId("room-timer")).toBeEnabled();
  });

  const NOTICE = {
    noticeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    phaseRevision: 0,
    trigger: "member" as const,
    initiatorUserId: "22222222-2222-4222-8222-222222222222",
    endsAt: Date.now() + 5000,
  };

  it("「次のステップへ」への返事として予告が届いたら、送信中を解除して予告の帯を出す", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(1),
    });
    advancePhase();
    expectSent(socket, { type: "phase:next", expectedRevision: 0 });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: { ...NOTICE, initiatorUserId: USER_ID },
        serverNow: Date.now(),
      }),
    );
    const band = screen.getByRole("status", { name: "次のステップへ進む予告" });
    expect(band).toHaveTextContent("あなたが進めます");
    // 予告の間は押せない。予告が消えれば、送信中のまま残らずに押せる。
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeDisabled();
    fireEvent.click(within(band).getByRole("button", { name: "まって！" }));
    expectSent(socket, { type: "phase:hold", noticeId: NOTICE.noticeId });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: null,
        reason: "withdrawn",
        serverNow: Date.now(),
      }),
    );
    expect(
      screen.queryByRole("status", { name: "次のステップへ進む予告" }),
    ).not.toBeInTheDocument();
    const next = screen.getByRole("button", { name: "次のステップへ" });
    expect(next).toBeEnabled();
    // 自分でやめただけなので、次へは光らせない。
    expect(next).not.toHaveAttribute("data-emphasized");
  });

  it("スマホ縦では、止まったことを見た目に出さず読み上げだけで知らせる", () => {
    mockPhoneWidth();
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(1),
    });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: NOTICE,
        serverNow: Date.now(),
      }),
    );
    // 読み上げは、空の要素が先にあって後から文が入った時だけ効く。
    const emptyRegions = [
      ...document.querySelectorAll<HTMLElement>(
        'p.sr-only[aria-live="polite"]:empty',
      ),
    ];
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: null,
        reason: "withdrawn",
        serverNow: Date.now(),
      }),
    );
    expect(notifyMocks.advanceNoticeWithdrawn).not.toHaveBeenCalled();
    expect(emptyRegions).toContain(screen.getByText("進むのをやめました"));
  });

  it("ほかの人の予告を「まって！」で止めると phase:hold を送り、止まった後は自分の「次のステップへ」を光らせる", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(1),
    });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: NOTICE,
        serverNow: Date.now(),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "まって！" }));
    const holds = socket.sent
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === "phase:hold");
    // 止めた人の userId は送らない（サーバーが接続から決める）。
    expect(holds).toEqual([{ type: "phase:hold", noticeId: NOTICE.noticeId }]);
    // 「まって！」を押した回数を、ステップの種類だけで数える。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("advance_notice_held", {
      kind: "write",
    });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: null,
        reason: "held",
        serverNow: Date.now(),
      }),
    );
    expect(
      screen.queryByRole("status", { name: "次のステップへ進む予告" }),
    ).not.toBeInTheDocument();
    // 止まったことだけを知らせる。誰が止めたかは届かないので出せない。
    expect(notifyMocks.advanceNoticeHeld).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toHaveAttribute("data-emphasized", "true");
  });

  it("予告の後に工程が進んだら、帯を消す", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(1),
    });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:notice",
        notice: NOTICE,
        serverNow: Date.now(),
      }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(2),
        phaseRevision: 1,
      }),
    );
    expect(
      screen.queryByRole("status", { name: "次のステップへ進む予告" }),
    ).not.toBeInTheDocument();
  });

  it.each(["phase:save-requested", "snapshot"] as const)(
    "旧%sの保存予約は進行を停止しない",
    (delivery) => {
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(1),
      });
      const pending = {
        transitionId: crypto.randomUUID(),
        expectedPhase: buildPhaseStep(1),
        expectedRevision: 0,
        deadlineAt: Date.now() + 2000,
        serverNow: Date.now(),
      };
      if (delivery === "phase:save-requested")
        act(() => socket.simulateServerMessage({ type: delivery, ...pending }));
      else
        act(() =>
          socket.simulateServerMessage({
            type: "snapshot",
            phase: buildPhaseStep(1),
            phaseRevision: 0,
            notes: [],
            members: [{ userId: USER_ID, name: "Yuki", color: "yellow" }],
            noteCreateProtocolVersion: 1,

            decision: null,
            carryovers: [],
            completedVoterIds: [],
            timer: {
              status: "running",
              endsAt: Date.now() + 60000,
              durationMs: 60000,
            },
            serverNow: Date.now(),
            pendingPhaseTransition: pending,
          }),
        );
      submitPrivateNote("工程切替前の本文");
      expectSent(socket, {
        type: "note:create",
        content: "工程切替前の本文",
      });
      act(() =>
        socket.simulateServerMessage({
          type: "timer:updated",
          timer: { status: "ended", durationMs: 60000 },
          serverNow: Date.now(),
        }),
      );
      advancePhase();
      expectSent(socket, {
        type: "phase:next",
        expectedPhase: buildPhaseStep(1),
        expectedRevision: 0,
      });
    },
  );

  it("工程進行が拒否されたら送信中を解除し、同じ工程から再試行できる", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      timer: { status: "ended", durationMs: 300000 },
      phase: buildPhaseStep(1),
      members: [{ userId: USER_ID, name: "Yuki Tanaka", color: "yellow" }],
      progress: {
        phaseRevision: 0,
        progressRevision: 1,
        connectedUserIds: [USER_ID],
        readyUserIds: [USER_ID],
        notReadyUserIds: [],
        canAdvance: true,
        allReady: true,
      },
    });
    advancePhase();
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeDisabled();
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "工程を進められません",
      }),
    );
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeEnabled();
    // 進めない理由は「次のステップへ」の待ちの表示が持つ。行き違いの断りは画面に出さない。
    expect(screen.queryByTestId("board-failure-notice")).toBeNull();
    advancePhase();
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "phase:next"),
    ).toHaveLength(2);
  });
});

describe("Step 2-1（問いの個人執筆）", () => {
  function connectAtHmwStep(notes: ProtocolNote[] = []) {
    return connectWithSnapshot(notes, {
      phase: buildPhaseStep(1, 2),
      carryovers: [buildCarryover({ content: "宿題を後回しにしてしまう" })],
      groups:
        notes.length >= 2
          ? [
              buildGroup({
                name: "フェーズ1のグループ",
                noteIds: notes.map((note) => note.id),
              }),
            ]
          : undefined,
    });
  }

  it("課題を決めて問いのフェーズへ進むと、盤面を移る動きを重ね、終わってからステップガイドを開く", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(5, 1),
      carryovers: [buildCarryover({ content: "宿題を後回しにしてしまう" })],
    });
    // 問いの個人作業のガイドはまだ見ていない。
    localStorage.removeItem(stepGuideSeenStorageKey(USER_ID, "2-1"));
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    expect(
      screen.queryByTestId("phase-transition-overlay"),
    ).not.toBeInTheDocument();

    act(() => {
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(1, 2),
        phaseRevision: 1,
        decision: null,
      });
    });

    expect(screen.getByTestId("phase-transition-overlay")).toHaveTextContent(
      "問いのフェーズの盤面に移りました",
    );
    expect(screen.getByTestId("phase-transition-carryover")).toHaveTextContent(
      "宿題を後回しにしてしまう",
    );
    // 動きの間は、ガイドを開かず、運ばれてくる決定と重なる欄を隠す。
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      document.querySelector("[data-phase-transitioning]"),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(PHASE_TRANSITION_MS);
    });

    expect(
      screen.queryByTestId("phase-transition-overlay"),
    ).not.toBeInTheDocument();
    expect(
      document.querySelector("[data-phase-transitioning]"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("課題から問いへ移る間、左の枠に直前の課題の盤面の写しを置き、本物の盤面は同じ要素のまま移る先の枠に入れる", () => {
    const { socket } = connectWithSnapshot(
      [protocolNote({ content: "課題の盤面に貼った付箋" })],
      {
        phase: buildPhaseStep(5, 1),
        carryovers: [buildCarryover({ content: "宿題を後回しにしてしまう" })],
      },
    );
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const board = screen.getByTestId("board-frame");

    act(() => {
      // フェーズの境界では、RoomDO は次のフェーズの snapshot を先に送り直す。
      socket.simulateServerMessage({
        type: "snapshot",
        moveProtocolVersion: 1,
        noteCreateProtocolVersion: 1,
        phaseRevision: 1,
        notes: [],
        members: [],
        phase: buildPhaseStep(1, 2),
        sharing: null,
        decision: null,
        outcomePublished: false,
        carryovers: [buildCarryover({ content: "宿題を後回しにしてしまう" })],
        completedVoterIds: [],
        timer: {
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        },
        serverNow: Date.now(),
      });
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(1, 2),
        phaseRevision: 1,
        decision: null,
      });
    });

    // 本物の盤面はもう問いの盤面で、前の付箋は無い。写しだけが直前の課題の盤面を持つ。
    expect(screen.getByTestId("board-frame")).toBe(board);
    expect(board).not.toHaveTextContent("課題の盤面に貼った付箋");
    const stage = board.closest<HTMLElement>(
      '[data-phase-transition-stage="active"]',
    );
    if (!stage) throw new Error("盤面が移る動きの中に無い");
    expect(stage).toHaveAttribute("data-to", "2");
    const fromFrame = stage.querySelector<HTMLElement>('[data-role="from"]');
    if (!fromFrame) throw new Error("移る元の枠が無い");
    expect(
      within(fromFrame).getByText("課題の盤面に貼った付箋"),
    ).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(PHASE_TRANSITION_MS);
    });

    expect(screen.getByTestId("board-frame")).toBe(board);
    expect(
      board.closest('[data-phase-transition-stage="active"]'),
    ).not.toBeInTheDocument();
  });

  it("問いからアイデアへ移る間に測り直しても、上の進行バーは動き終えたときの盤面のヒントくんの位置で置く", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(4, 2),
      carryovers: [
        buildCarryover({ phase: 1, content: "宿題を後回しにしてしまう" }),
      ],
    });
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    // 動きの間は盤面の層を等倍のまま右へ 1536px ずらした所に置く（動き始めの姿）。
    // 盤面の中のヒントくんも同じだけずれ、盤面の外の HUD はずれない。
    const inMovingLayer = (element: HTMLElement) =>
      element.closest('[data-phase-transition-layer="active"]') !== null;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      function (this: HTMLElement) {
        if (this.dataset.phaseTransitionLayer === "active") return 1280;
        return this.dataset.testid === "board-step-bar" ? 400 : 0;
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.dataset.phaseTransitionLayer === "active")
          return new DOMRect(1536, 0, 1280, 800);
        if (this.dataset.phaseTransitionStage === "active")
          return new DOMRect(0, 0, 1280, 800);
        const shift = inMovingLayer(this) ? 1536 : 0;
        switch (this.dataset.testid) {
          case "board-header-row":
            return new DOMRect(0, 0, 1280, 60);
          case "board-control-hud":
            return new DOMRect(1000, 12, 268, 56);
          case "board-character":
            return new DOMRect(400 + shift, 12, 48, 48);
          default:
            return new DOMRect(0, 0, 0, 0);
        }
      },
    );

    act(() => {
      socket.simulateServerMessage({
        type: "snapshot",
        moveProtocolVersion: 1,
        noteCreateProtocolVersion: 1,
        phaseRevision: 1,
        notes: [],
        members: [],
        phase: buildPhaseStep(1, 3),
        sharing: null,
        decision: null,
        outcomePublished: false,
        carryovers: [
          buildCarryover({ phase: 1, content: "宿題を後回しにしてしまう" }),
          buildCarryover({
            phase: 2,
            content: "どうすれば宿題を先に始められるか",
          }),
        ],
        completedVoterIds: [],
        timer: {
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        },
        serverNow: Date.now(),
      });
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(1, 3),
        phaseRevision: 1,
        decision: null,
      });
    });
    const character = screen.getByTestId("board-character");
    expect(inMovingLayer(character)).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });

    // 動き終えたときのヒントくんの右（448px）から 12px 空けた所。動きの途中の位置（1996px）へ逃がさない。
    expect(
      screen
        .getByTestId("board-header-row")
        .style.getPropertyValue("--board-step-bar-left"),
    ).toBe("460px");
  });

  it("持ち越された決定課題を表示する", () => {
    connectAtHmwStep();

    expect(screen.getByText("決定した課題")).toBeInTheDocument();
    expect(screen.getByText("宿題を後回しにしてしまう")).toBeInTheDocument();
  });

  it("入力欄に書いた本文を含めて note:create を送る", () => {
    const { socket } = connectAtHmwStep();

    submitPrivateNote("問いに対する個人の考え");

    expect(socket.sent.map((raw) => JSON.parse(raw))).toContainEqual(
      expect.objectContaining({
        type: "note:create",
        operationId: expect.any(String),
        content: "問いに対する個人の考え",
      }),
    );
    const manualCreate = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.operationId);
    expect(manualCreate.content).toBe("問いに対する個人の考え");
  });

  it("Step 2-1 ではフェーズ1の共有付箋・グループをボードに描画しない", () => {
    connectAtHmwStep([
      protocolNote({ content: "フェーズ1の共有付箋", visibility: "shared" }),
      protocolNote({
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        content: "フェーズ1の共有付箋2",
        visibility: "shared",
      }),
    ]);

    expect(
      screen.queryByDisplayValue("フェーズ1の共有付箋"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("フェーズ1のグループ")).not.toBeInTheDocument();
  });

  it("Step 1-1 では問いのテンプレートパネルを表示しない", () => {
    connectWithSnapshot([], { phase: buildPhaseStep(1) });

    expect(screen.queryByTestId("hmw-template-panel")).not.toBeInTheDocument();
  });

  it("フェーズ1では持ち越しが届いていても決定課題バナーを掲示しない", () => {
    // 現サーバーはフェーズ1の snapshot に carryovers を入れないが、
    // 「掲示はフェーズ2の間だけ」というクライアント側ポリシーを固定する。
    connectWithSnapshot([], {
      phase: buildPhaseStep(1),
      carryovers: [buildCarryover()],
    });

    expect(screen.queryByText("決定した課題")).not.toBeInTheDocument();
  });
});

describe("Step 3-1（アイデア個人執筆）", () => {
  it("フェーズ1とフェーズ2で決定した内容を両方表示する", () => {
    connectWithSnapshot([], {
      phase: buildPhaseStep(1, 3),
      carryovers: [
        buildCarryover({ phase: 1, content: "優先順位を決められない" }),
        buildCarryover({ phase: 2, content: "どうすれば着手しやすくできるか" }),
      ],
    });

    fireEvent.click(screen.getByRole("button", { name: "決定した課題" }));
    expect(screen.getByText("優先順位を決められない")).toBeInTheDocument();
    expect(
      screen.getByText("どうすれば着手しやすくできるか"),
    ).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "決定した問い" }));
    expect(screen.getByText("優先順位を決められない")).not.toBeVisible();
    expect(
      screen.getByText("どうすれば着手しやすくできるか"),
    ).toBeInTheDocument();
  });

  it("発想のヒントを選ぶと、＋と同じく操作IDつきで文言つき note:create を送る", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1, 3),
    });
    fireEvent.click(screen.getByRole("button", { name: "考えるヒントを開く" }));
    fireEvent.click(screen.getByRole("button", { name: "もっと簡単に" }));

    expect(socket.sent.map((raw) => JSON.parse(raw))).toContainEqual({
      type: "note:create",
      operationId: expect.any(String),
      content: "もっと簡単に",
    });
  });
});

describe("Step 3-2〜3-5（2軸マッピング）", () => {
  it("Step 3-3はボード上にマップを表示し、マイ付箋を出さない", () => {
    const { socket } = connectWithSnapshot([protocolNote({ x: 25, y: 75 })], {
      phase: buildPhaseStep(3, 3),
    });
    const plane = screen.getByTestId("idea-value-feasibility-map-plane");
    const world = screen.getByTestId("board-canvas");
    expect(screen.queryByTestId("private-notes-dock")).not.toBeInTheDocument();
    expect(world).toContainElement(plane);
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter(
          (m) => m.type === "note:drag:move" || m.type === "note:drag:end",
        ),
    ).toEqual([]);
  });
  it.each([3, 5])(
    "Step 3-%iでは付箋だけを移動し、カメラを動かさない",
    (step) => {
      const { socket } = connectWithSnapshot([protocolNote({ x: 25, y: 75 })], {
        phase: buildPhaseStep(step, 3),
      });
      const canvas = screen.getByTestId("board-canvas");
      const plane = screen.getByTestId("idea-value-feasibility-map-plane");
      const cameraBefore = canvas.style.transform;
      const scroller = canvas.parentElement;
      if (!scroller) throw new Error("ボードスクローラーがありません");
      Object.defineProperty(scroller, "getBoundingClientRect", {
        value: () => ({
          left: 0,
          top: 0,
          right: 600,
          bottom: 600,
          width: 600,
          height: 600,
        }),
      });
      const positionArea = screen.getByTestId(
        "idea-value-feasibility-map-plane",
      );
      Object.defineProperty(positionArea, "getBoundingClientRect", {
        value: () => ({
          left: 100,
          top: 100,
          right: 500,
          bottom: 500,
          width: 400,
          height: 400,
        }),
      });

      const mappedNote = within(plane).getByTestId(
        "idea-value-feasibility-map-note-cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      );
      const note = within(mappedNote).getByTestId("note-card");

      const surface = within(note).getByRole("button", { name: "付箋" });
      note.getBoundingClientRect = () => new DOMRect(100, 125, 200, 150);
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 200,
        clientY: 200,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 210,
        clientY: 210,
      });
      const root = screen.getByTestId("room-board-view-root");
      fireEvent.pointerMove(root, {
        buttons: 1,
        pointerId: 1,
        clientX: 310,
        clientY: 310,
      });
      fireEvent.pointerUp(root, {
        pointerId: 1,
        clientX: 310,
        clientY: 310,
      });

      const end = socket.sent
        .map((raw) => JSON.parse(raw))
        .find((message) => message.type === "note:move:commit");
      // 閾値を越える移動もpointerdownからの実移動量に含め、
      // 400×400pxのマップ全体に対して最終的な110pxの移動を反映する。
      expect(end.delta.x).toBeCloseTo((110 / 400) * 100);
      expect(end.delta.y).toBeCloseTo(-(110 / 400) * 100);
      expect(canvas.style.transform).toBe(cameraBefore);
    },
  );

  it("Step 3-2でマイ付箋を2軸マップ上へ公開する", () => {
    const privateNote = protocolNote({ visibility: "private" });
    const { socket } = connectWithSnapshot([privateNote], {
      phase: buildPhaseStep(2, 3),
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        right: 600,
        bottom: 600,
        width: 600,
        height: 600,
      }),
    });
    const positionArea = screen.getByTestId("idea-value-feasibility-map-plane");
    Object.defineProperty(positionArea, "getBoundingClientRect", {
      value: () => ({
        left: 100,
        top: 100,
        right: 500,
        bottom: 500,
        width: 400,
        height: 400,
      }),
    });

    const toolbar = openPrivateNotesToolbar();
    const handle = within(toolbar).getByRole("button", { name: "付箋" });
    Object.defineProperty(
      within(toolbar).getByTestId("note-card"),
      "getBoundingClientRect",
      {
        value: () => ({
          left: 500,
          top: 0,
          right: 700,
          bottom: 150,
          width: 200,
          height: 150,
        }),
      },
    );
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      clientX: 600,
      clientY: 20,
    });
    fireEvent.pointerMove(handle, {
      buttons: 1,
      pointerId: 1,
      clientX: 605,
      clientY: 25,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 1,
      clientX: 300,
      clientY: 300,
    });

    expect(
      socket.sent.some(
        (message) => JSON.parse(message).type === "note:publish",
      ),
    ).toBe(false);
    const preview = screen.getByTestId("private-note-drag-preview");
    const previewScale = Number(
      preview.style.transform.match(/scale\(([^)]+)/)?.[1] ?? 1,
    );
    const previewSize = {
      width: Number.parseFloat(preview.style.width) * previewScale,
      height: Number.parseFloat(preview.style.height) * previewScale,
    };
    const previewPosition = {
      left: Number.parseFloat(preview.style.left),
      top: Number.parseFloat(preview.style.top),
    };
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 300, clientY: 300 });

    const publish = socket.sent
      .map((message) => JSON.parse(message))
      .find((message) => message.type === "note:publish");
    expect(publish.noteId).toBe(NOTE_ID);
    expect(publish.x).toBeCloseTo(
      ((previewPosition.left + previewSize.width / 2 - 100) / 400) * 100,
    );
    expect(publish.y).toBeCloseTo(
      100 - ((previewPosition.top + previewSize.height / 2 - 100) / 400) * 100,
    );
  });

  it.each([4])(
    "Step 3-%iではマップ上の付箋をドラッグしても移動メッセージを送らない",
    (step) => {
      const { socket } = connectWithSnapshot([protocolNote({ x: 25, y: 75 })], {
        phase: buildPhaseStep(step, 3),
      });
      const note = within(
        screen.getByTestId("idea-value-feasibility-map-plane"),
      ).getByTestId("note-card");
      const surface = within(note).getByRole("button", {
        name: "付箋",
        hidden: true,
      });

      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 200,
        clientY: 200,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 210,
        clientY: 210,
      });
      fireEvent.pointerUp(surface, {
        pointerId: 1,
        clientX: 210,
        clientY: 210,
      });

      expect(
        socket.sent.map((payload) => JSON.parse(payload).type),
      ).not.toContain("note:drag:move");
      expect(
        socket.sent.map((payload) => JSON.parse(payload).type),
      ).not.toContain("note:drag:end");
    },
  );
});

describe("ボードの参加者退出", () => {
  it("参加者一覧から確認し、拒否後は同じ画面で再試行できる", () => {
    const { socket } = connectWithSnapshot();
    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        notes: [],
        members: [
          { userId: USER_ID, name: "Yuki Tanaka", color: "yellow" },
          { userId: OTHER_USER_ID, name: "Other", color: "blue" },
        ],
        phase: buildPhaseStep(1),
        phaseRevision: 0,

        decision: null,
        outcomePublished: false,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /参加者/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Other：ルームから外す" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "ルームから外す" }));
    const operation = JSON.parse(socket.sent.at(-1) ?? "");
    expect(operation).toMatchObject({
      type: "member:remove",
      targetUserId: OTHER_USER_ID,
    });
    act(() =>
      socket.simulateServerMessage({
        type: "error",
        code: "forbidden",
        message: "現在の参加者を選び直してください",
        operationId: operation.operationId,
      }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("現在の参加者");
    fireEvent.click(screen.getByRole("button", { name: "ルームから外す" }));
    const retry = JSON.parse(socket.sent.at(-1) ?? "");
    expect(retry.operationId).not.toBe(operation.operationId);
    act(() =>
      socket.simulateServerMessage({
        type: "member_left",
        userId: OTHER_USER_ID,
      }),
    );
    act(() =>
      socket.simulateServerMessage({
        type: "member:removed",
        targetUserId: OTHER_USER_ID,
        operationId: retry.operationId,
      }),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("参加者一覧の AI の席を確認して外すと、その席だけが一覧から消える", () => {
    const seats = [
      "33333333-3333-4333-8333-333333333333",
      "44444444-4444-4444-8444-444444444444",
    ];
    const { socket } = connectWithSnapshot();
    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        notes: [],
        members: [{ userId: USER_ID, name: "Yuki Tanaka", color: "yellow" }],
        aiSeats: seats.map((seatId) => ({ seatId })),
        phase: buildPhaseStep(1),
        phaseRevision: 0,
        decision: null,
        outcomePublished: false,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /参加者/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "AI 1：ルームから外す" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("AI 1");
    fireEvent.click(screen.getByRole("button", { name: "ルームから外す" }));
    const operation = JSON.parse(socket.sent.at(-1) ?? "");
    expect(operation).toMatchObject({
      type: "member:remove",
      targetUserId: seats[0],
    });
    act(() => {
      socket.simulateServerMessage({ type: "ai-seat:left", seatId: seats[0] });
      socket.simulateServerMessage({
        type: "member:removed",
        targetUserId: seats[0],
        operationId: operation.operationId,
      });
    });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /参加者/ }));
    expect(
      screen.getByRole("button", { name: "AI：ルームから外す" }),
    ).toBeVisible();
  });
});

describe("transaction interruption DOM", () => {
  it.each(["Escape", "blur", "release-missed"])(
    "%sでpreviewを取消し復帰pointerupでcommitしない",
    (reason) => {
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(2, 1),
        moveProtocolVersion: 1,
      });
      const scroller = screen.getByTestId("board-scroller");
      const surface = within(screen.getByTestId("board-canvas")).getByRole(
        "button",
        { name: "付箋" },
      );
      fireEvent.pointerDown(surface, {
        pointerId: 7,
        clientX: 100,
        clientY: 100,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 7,
        clientX: 110,
        clientY: 110,
      });
      expectSent(socket, { type: "note:move:start" });
      if (reason === "Escape") fireEvent.keyDown(window, { key: "Escape" });
      else if (reason === "blur") fireEvent.blur(window);
      else {
        // 盤面が捕捉を失い、ボタンが離れた移動が届いても、離す合図が届かないまま時間が経つ。
        vi.useFakeTimers();
        try {
          fireEvent.lostPointerCapture(scroller, { pointerId: 7 });
          fireEvent.pointerMove(scroller, {
            buttons: 0,
            pointerId: 7,
            clientX: 140,
            clientY: 140,
          });
          act(() => {
            vi.advanceTimersByTime(501);
          });
        } finally {
          vi.useRealTimers();
        }
      }
      fireEvent.pointerUp(scroller, {
        pointerId: 7,
        clientX: 150,
        clientY: 150,
      });
      expectSent(socket, { type: "note:move:cancel" });
      expect(
        socket.sent
          .map((v) => JSON.parse(v))
          .filter((m) => m.type === "note:move:commit"),
      ).toHaveLength(0);
    },
  );
  it("NoteCardからscrollerへのcapture移管ではpreviewを取消さない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2, 1),
      moveProtocolVersion: 1,
    });
    const scroller = screen.getByTestId("board-scroller");
    let capturedPointerId: number | null = null;
    scroller.setPointerCapture = vi.fn((pointerId: number) => {
      capturedPointerId = pointerId;
    });
    scroller.hasPointerCapture = vi.fn(
      (pointerId: number) => capturedPointerId === pointerId,
    );
    const surface = within(screen.getByTestId("board-canvas")).getByRole(
      "button",
      { name: "付箋" },
    );
    fireEvent.pointerDown(surface, {
      pointerId: 7,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 7,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.lostPointerCapture(surface, { pointerId: 7 });
    fireEvent.pointerUp(scroller, { pointerId: 7, clientX: 150, clientY: 150 });
    expectSent(socket, { type: "note:move:commit" });
    expect(
      socket.sent
        .map((v) => JSON.parse(v))
        .filter((m) => m.type === "note:move:cancel"),
    ).toHaveLength(0);
  });
  // 速く振りながら離すと、ブラウザは「ボタンが離れた移動」（buttons=0）を離す合図より先に届け、
  // その移動の直前に盤面の捕捉を外す（Chrome で確認。計測の flick-release）。
  it("速く振って離し、盤面が捕捉を失ってボタンが離れた移動が先に届いても、離した位置で移動を確定する", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2, 1),
      moveProtocolVersion: 1,
    });
    const scroller = screen.getByTestId("board-scroller");
    const root = screen.getByTestId("room-board-view-root");
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
    const surface = within(screen.getByTestId("board-canvas")).getByRole(
      "button",
      { name: "付箋" },
    );
    fireEvent.pointerDown(surface, {
      pointerId: 7,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      pointerId: 7,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.lostPointerCapture(surface, { pointerId: 7 });
    fireEvent.lostPointerCapture(scroller, { pointerId: 7 });
    // 捕捉が無いので、以後のイベントはカーソルの下の要素へ届く。盤面の外（マイ付箋の欄など）の上でも、
    // 掴んでいる間は「カーソルが盤面を離れた」を送らない（RoomDO が移動を取り消すため）。
    fireEvent.pointerLeave(scroller, { pointerId: 7 });
    fireEvent.pointerMove(root, {
      buttons: 0,
      pointerId: 7,
      clientX: 1200,
      clientY: 240,
    });
    const beforeRelease = socket.sent.map((v) => JSON.parse(v));
    expect(
      beforeRelease.filter((m) => m.type === "note:move:cancel"),
    ).toHaveLength(0);
    expect(beforeRelease.filter((m) => m.type === "cursor:leave")).toHaveLength(
      0,
    );
    expect(beforeRelease.some((m) => m.type === "cursor:update")).toBe(true);
    fireEvent.pointerUp(root, { pointerId: 7, clientX: 1210, clientY: 260 });
    const sent = socket.sent.map((v) => JSON.parse(v));
    expect(sent.filter((m) => m.type === "note:move:cancel")).toHaveLength(0);
    expect(sent.filter((m) => m.type === "note:move:commit")).toEqual([
      expect.objectContaining({ delta: { x: 1110, y: 160 } }),
    ]);
  });
});

describe("pointer origin interruption DOM", () => {
  it.each(["Escape", "blur"])(
    "閾値前の%sでgestureを破棄し復帰move/upで開始しない",
    (reason) => {
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(2, 1),
        moveProtocolVersion: 1,
      });
      const surface = within(screen.getByTestId("board-canvas")).getByRole(
        "button",
        { name: "付箋" },
      );
      fireEvent.pointerDown(surface, {
        pointerId: 7,
        clientX: 100,
        clientY: 100,
      });
      if (reason === "Escape") fireEvent.keyDown(window, { key: "Escape" });
      else fireEvent.blur(window);
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 7,
        clientX: 130,
        clientY: 130,
      });
      fireEvent.pointerUp(surface, {
        pointerId: 7,
        clientX: 150,
        clientY: 150,
      });
      expect(
        socket.sent
          .map((v) => JSON.parse(v))
          .filter((m) => m.type.startsWith("note:move:")),
      ).toHaveLength(0);
    },
  );
});

describe("pending interruption DOM", () => {
  it.each(["Escape", "blur"])(
    "送信後の%sでは取消成功扱いせず照会だけ送る",
    (reason) => {
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(2, 1),
        moveProtocolVersion: 1,
      });
      const surface = within(screen.getByTestId("board-canvas")).getByRole(
        "button",
        { name: "付箋" },
      );
      fireEvent.pointerDown(surface, {
        pointerId: 7,
        clientX: 100,
        clientY: 100,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 7,
        clientX: 110,
        clientY: 110,
      });
      fireEvent.pointerUp(screen.getByTestId("board-scroller"), {
        pointerId: 7,
        clientX: 150,
        clientY: 150,
      });
      if (reason === "Escape") fireEvent.keyDown(window, { key: "Escape" });
      else fireEvent.blur(window);
      const messages = socket.sent.map((v) => JSON.parse(v));
      expect(
        messages.filter((m) => m.type === "note:move:commit"),
      ).toHaveLength(1);
      expect(
        messages.filter((m) => m.type === "note:move:cancel"),
      ).toHaveLength(0);
      expect(
        messages.filter((m) => m.type === "note:move:status"),
      ).toHaveLength(1);
    },
  );
});

it.each([401, 404])(
  "再接続の終端%sで入力中の本文を消さず回収欄へ渡す",
  async (status) => {
    sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status })),
    );
    const { socket, view } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2),
    });
    fireEvent.change(screen.getByDisplayValue("最初の付箋"), {
      target: { value: "保存前に切れた文章" },
    });
    await act(async () => socket.simulateUnexpectedClose());
    expect(
      screen.getByRole("link", {
        name: status === 401 ? "再読み込み" : "ホームへ戻る",
      }),
    ).toHaveAttribute("href", status === 401 ? `/rooms/${ROOM_ID}` : "/home");
    if (status === 401) {
      expect(screen.getByText("接続が切れました")).toBeVisible();
      expect(document.querySelector('a[href^="/login"]')).toBeNull();
      expect(screen.getByRole("button", { name: "次の人へ" })).toBeDisabled();
    }
    fireEvent.click(screen.getByRole("button", { name: "確認・コピー" }));
    expect(screen.getByRole("textbox", { name: "未反映の文章 1" })).toHaveValue(
      "保存前に切れた文章",
    );
    expect(socket.sent.map((s) => JSON.parse(s))).not.toContainEqual(
      expect.objectContaining({ type: "note:update-content" }),
    );
    view.unmount();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  },
);

it.each(["blur", "compositionEnd", "change"] as const)(
  "認証期限の専用close後の%sで回収文を失わず確認・コピーできる",
  async (lateEvent) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.stubGlobal("fetch", vi.fn());
    const { socket, view } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(2),
    });
    fireEvent.change(screen.getByDisplayValue("最初の付箋"), {
      target: { value: "期限切れでも残す入力文" },
    });
    await act(async () => socket.simulateAuthRequiredClose());
    expect(screen.getByText("接続が切れました")).toBeVisible();
    expect(screen.getByRole("link", { name: "再読み込み" })).toHaveAttribute(
      "href",
      `/rooms/${ROOM_ID}`,
    );
    expect(document.querySelector('a[href^="/login"]')).toBeNull();
    expect(navigationMocks.replace).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "次の人へ" })).toBeDisabled();
    // 回収UIへフォーカスを移すと、盤面に残ったtextareaの遅延blurが届く。
    const staleEditor = screen.getByDisplayValue("最初の付箋");
    if (lateEvent === "blur") fireEvent.blur(staleEditor);
    else if (lateEvent === "compositionEnd")
      fireEvent.compositionEnd(staleEditor);
    else
      fireEvent.change(staleEditor, { target: { value: "遅延した古い本文" } });
    fireEvent.click(screen.getByRole("button", { name: "確認・コピー" }));
    expect(screen.getByRole("textbox", { name: "未反映の文章 1" })).toHaveValue(
      "期限切れでも残す入力文",
    );
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("期限切れでも残す入力文"),
    );
    expect(socket.sent.map((s) => JSON.parse(s))).not.toContainEqual(
      expect.objectContaining({ type: "note:update-content" }),
    );
    expect(
      sessionStorage.getItem(`idea-boost:note-drafts:v1:${USER_ID}:${ROOM_ID}`),
    ).toContain("期限切れでも残す入力文");
    view.unmount();
    vi.unstubAllGlobals();
  },
);

describe("直前のステップへの復元", () => {
  it("2段階の確認後だけ現在の世代を付けて送信し、送信中は重複操作を止める", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1, 2),
    });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(1, 2),
        phaseRevision: 7,
        rollbackTarget: buildPhaseStep(5, 1),
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "直前のステップに戻る" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "決定へ戻る" }));
    expect(
      socket.sent
        .map((s) => JSON.parse(s))
        .some((m) => m.type === "phase:rollback"),
    ).toBe(false);
    fireEvent.pointerDown(screen.getByRole("button", { name: "決定へ戻る" }));
    fireEvent.click(screen.getByRole("button", { name: "決定へ戻る" }));
    expectSent(socket, {
      type: "phase:rollback",
      expectedPhase: buildPhaseStep(1, 2),
      expectedRevision: 7,
    });
    expect(
      screen.queryByRole("button", { name: "直前のステップに戻る" }),
    ).not.toBeInTheDocument();
  });
  it("世代の変化で古い最終確認を閉じる", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1, 2),
    });
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(1, 2),
        phaseRevision: 7,
        rollbackTarget: buildPhaseStep(5, 1),
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "直前のステップに戻る" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "決定へ戻る" }));
    act(() =>
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(1, 2),
        phaseRevision: 8,
        rollbackTarget: buildPhaseStep(5, 1),
      }),
    );
    expect(
      screen.queryByRole("button", { name: "決定へ戻る" }),
    ).not.toBeInTheDocument();
    expect(
      socket.sent
        .map((s) => JSON.parse(s))
        .some((m) => m.type === "phase:rollback"),
    ).toBe(false);
  });
});

it("他のホストが戻した後、参加者の古いIME確定・blurで復元済み本文を上書きしない", async () => {
  sessionStorage.clear();
  const { socket } = connectWithSnapshot(
    [protocolNote({ visibility: "private", content: "復元前の本文" })],
    { phase: buildPhaseStep(2) },
  );
  openPrivateNotesToolbar();
  const surface = screen.getByRole("button", { name: "付箋" });
  fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.keyDown(surface, { key: "Enter" });
  const staleEditor = screen.getByDisplayValue("復元前の本文");
  fireEvent.compositionStart(staleEditor);
  fireEvent.change(staleEditor, { target: { value: "取り消された変換途中" } });
  act(() =>
    socket.simulateServerMessage({
      type: "snapshot",
      notes: [protocolNote({ visibility: "private", content: "復元した本文" })],
      members: [],
      phase: buildPhaseStep(1),
      phaseRevision: 4,
      rollbackRevision: 4,

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: Date.now(),
    }),
  );
  expect(screen.getByDisplayValue("復元した本文")).toBeVisible();
  // ネイティブIMEが破棄前の入力要素へ遅れて確定値を届けても送信しない。
  fireEvent.compositionEnd(staleEditor, {
    target: { value: "取り消された確定本文" },
  });
  fireEvent.blur(staleEditor);
  await act(async () => {});
  expect(socket.sent.map((s) => JSON.parse(s))).not.toContainEqual(
    expect.objectContaining({
      type: "note:update-content",
      content: "取り消された確定本文",
    }),
  );
  expect(screen.getByDisplayValue("復元した本文")).toBeVisible();
  expect(
    sessionStorage.getItem(`idea-boost:note-drafts:v1:${USER_ID}:${ROOM_ID}`),
  ).toBeNull();
});

it.each([1, 2, 3] as const)(
  "同段階%iの個人→共有snapshotと工程更新でも本人のIME入力要素と編集を維持する",
  async (phase) => {
    const original = protocolNote({
      visibility: "private",
      content: "個人工程の本文",
    });
    const { socket } = connectWithSnapshot([original], {
      phase: buildPhaseStep(1, phase),
    });
    const toolbar = openPrivateNotesToolbar();
    const surface = within(toolbar).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.keyDown(surface, { key: "Enter" });
    const editor = screen.getByDisplayValue("個人工程の本文");
    expect(editor).not.toHaveAttribute("readonly");
    fireEvent.compositionStart(editor);
    fireEvent.change(editor, { target: { value: "かんじへんかん" } });
    act(() => {
      socket.simulateServerMessage({
        type: "snapshot",
        notes: [original],
        members: [],
        phase: buildPhaseStep(2, phase),
        phaseRevision: 1,

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: {
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        },
        serverNow: Date.now(),
      });
    });
    expect(editor).not.toHaveAttribute("readonly");
    act(() => {
      socket.simulateServerMessage({
        type: "phase:updated",
        phase: buildPhaseStep(2, phase),
        phaseRevision: 1,
      });
    });
    expect(screen.getByDisplayValue("かんじへんかん")).toBe(editor);
    expect(editor).not.toHaveAttribute("readonly");
    expect(editor).toHaveFocus();
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual(
      expect.objectContaining({ type: "note:update-content" }),
    );
    fireEvent.compositionEnd(editor, { target: { value: "漢字変換" } });
    fireEvent.blur(editor);
    await act(async () => {});
    const saves = socket.sent
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === "note:update-content");
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({
      content: "漢字変換",
      expectedPhaseRevision: 1,
    });
    act(() => {
      socket.simulateServerMessage({
        type: "note:updated",
        note: { ...original, content: "漢字変換", contentRevision: 1 },
      });
      socket.simulateServerMessage({
        type: "note:content-saved",
        operationId: saves[0].operationId,
        noteId: NOTE_ID,
        contentRevision: 1,
      });
    });
    expect(screen.getByDisplayValue("漢字変換")).toBeVisible();
    expect(
      sessionStorage.getItem(`idea-boost:note-drafts:v1:${USER_ID}:${ROOM_ID}`),
    ).toBeNull();
  },
);

it.each(["別段階", "非編集", "復元", "削除", "共有済み"] as const)(
  "IME入力中でも%sでは個人→共有の編集継続を許可せず古い確定を送らない",
  async (stop) => {
    const original = protocolNote({
      visibility: "private",
      content: "停止前の本文",
    });
    const { socket } = connectWithSnapshot([original], {
      phase: buildPhaseStep(1),
    });
    const surface = within(openPrivateNotesToolbar()).getByRole("button", {
      name: "付箋",
    });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.keyDown(surface, { key: "Enter" });
    const editor = screen.getByDisplayValue("停止前の本文");
    fireEvent.compositionStart(editor);
    fireEvent.change(editor, { target: { value: "取り消す変換" } });
    const phase =
      stop === "別段階"
        ? buildPhaseStep(2, 2)
        : stop === "非編集"
          ? buildPhaseStep(3)
          : buildPhaseStep(2);
    act(() =>
      socket.simulateServerMessage({
        type: "snapshot",
        notes:
          stop === "削除"
            ? []
            : [
                {
                  ...original,
                  ...(stop === "共有済み" ? { visibility: "shared" } : {}),
                },
              ],
        members: [],
        phase,
        phaseRevision: 1,
        ...(stop === "復元" ? { rollbackRevision: 1 } : {}),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    expect(editor.isConnected && !editor.hasAttribute("readonly")).toBe(false);
    fireEvent.compositionEnd(editor, {
      target: { value: "取り消された確定値" },
    });
    fireEvent.blur(editor);
    await act(async () => {});
    expect(socket.sent.map((raw) => JSON.parse(raw))).not.toContainEqual(
      expect.objectContaining({
        type: "note:update-content",
        content: "取り消された確定値",
      }),
    );
  },
);

it("採用後に移動した付箋を画面のUndoから元に戻せる", () => {
  const note = protocolNote();
  const { socket } = connectWithSnapshot([note], {
    phase: buildPhaseStep(4, 2),
    moveProtocolVersion: 1,
    decision: { phase: 2, noteId: NOTE_ID, decidedBy: USER_ID },
  });
  const surface = within(screen.getByTestId("board-canvas")).getByRole(
    "button",
    { name: "付箋" },
  );
  fireEvent.pointerDown(surface, { pointerId: 7, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(surface, {
    buttons: 1,
    pointerId: 7,
    clientX: 110,
    clientY: 110,
  });
  const start = socket.sent
    .map((raw) => JSON.parse(raw))
    .find((message) => message.type === "note:move:start");
  expect(start).toBeDefined();
  fireEvent.pointerUp(screen.getByTestId("board-scroller"), {
    pointerId: 7,
    clientX: 150,
    clientY: 150,
  });
  const before = {
    noteId: NOTE_ID,
    x: note.x,
    y: note.y,
    positionRevision: 0,
    visibilityRevision: 0,
  };
  const after = { ...before, x: note.x + 50, positionRevision: 1 };
  act(() =>
    socket.simulateServerMessage({
      type: "note:move:result",
      operationId: start.operationId,
      status: "accepted",
      receipt: {
        operationId: start.operationId,
        phaseRevision: 0,
        coordinateSpace: "canvas",
        before: [before],
        after: [after],
        groupsBefore: [],
        groupsAfter: [],
        groupRevisionBefore: 0,
        groupRevisionAfter: 0,
        mapRevision: 0,
        affected: [
          { noteId: NOTE_ID, positionRevision: 1, visibilityRevision: 0 },
        ],
        changed: true,
      },
    }),
  );
  const undo = screen.getByRole("button", {
    name: "移動を元に戻す",
  });
  expect(undo).toBeEnabled();
  fireEvent.click(undo);
  expectSent(socket, {
    type: "note:move:inverse",
    sourceOperationId: start.operationId,
  });
});

describe("ルームメニューの本人情報操作", () => {
  it("ゲストは確認をキャンセルすると送信せず、ログアウトを選ぶとsignOutActionを呼ぶ", async () => {
    const signOutAction = vi.fn().mockResolvedValue(undefined);
    renderBoard({ sessionKind: "guest", signOutAction });
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    const menu = screen.getByRole("dialog", { name: "ルームメニュー" });
    const remove = within(menu).getByRole("button", {
      name: "ログアウト",
    });
    fireEvent.click(remove);
    let confirmation = screen.getByRole("alertdialog", {
      name: "ログアウトしますか？",
    });
    expect(signOutAction).not.toHaveBeenCalled();
    fireEvent.click(
      within(confirmation).getByRole("button", { name: "キャンセル" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(signOutAction).not.toHaveBeenCalled();
    fireEvent.click(remove);
    confirmation = screen.getByRole("alertdialog", {
      name: "ログアウトしますか？",
    });
    fireEvent.click(
      within(confirmation).getByRole("button", { name: "ログアウト" }),
    );
    await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
  });
  it("accountはログアウトを表示しsignOutActionを呼ぶ", async () => {
    const signOutAction = vi.fn().mockResolvedValue(undefined);
    renderBoard({ sessionKind: "account", signOutAction });
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    const menu = screen.getByRole("dialog", { name: "ルームメニュー" });
    fireEvent.click(within(menu).getByRole("button", { name: "ログアウト" }));
    await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("成果を残して成果の盤面へ移るとき", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status: 404 })),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const finished = (outcomePublished: boolean) =>
    connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5, 3),
      timer: { status: "ended", durationMs: 600_000 },
      decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
      carryovers: [
        buildCarryover({ phase: 1, content: "課題" }),
        buildCarryover({ phase: 2, content: "問い" }),
      ],
      outcomePublished,
      outcomeOpening: <div data-testid="outcome-opening" />,
    });

  it("成果を残したら、移る先の盤面が開くまで、ページから渡された待ちの画面をかぶせる", async () => {
    finished(true);
    expect(await screen.findByTestId("outcome-opening")).toBeInTheDocument();
    expect(navigationMocks.replace).toHaveBeenCalledWith(
      `/completed-rooms/${ROOM_ID}`,
    );
  });

  it("成果を残す前は、待ちの画面を出さない", () => {
    finished(false);
    expect(screen.queryByTestId("outcome-opening")).not.toBeInTheDocument();
  });
});

describe("RoomBoard の言葉をつまむ", () => {
  it("2-1 で開くと RoomDO に頼み、届いた言葉を出す", () => {
    const { socket } = connectWithSnapshot([], {
      phase: buildPhaseStep(1, 2),
      carryovers: [buildCarryover({ phase: 1, content: "列が長い" })],
    });
    fireEvent.click(screen.getByRole("button", { name: "言葉をつまむ" }));
    const request = socket.sent
      .map((data) => JSON.parse(data))
      .find((message) => message.type === "word-swaps:open");
    act(() =>
      socket.simulateServerMessage({
        type: "word-swaps:result",
        requestId: request.requestId,
        status: "ready",
        parts: [
          { kind: "what", words: ["列", "会計", "返却"] },
          { text: "が長い" },
        ],
      }),
    );
    expect(
      screen.getByRole("button", { name: "何「列」を入れ替える" }),
    ).toBeVisible();
  });
});

describe("成果を残したあとの AI", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      withFollowThroughFetch(
        vi.fn().mockResolvedValue(Response.json({}, { status: 404 })),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["有効", undefined, true],
    ["無効（AI_FEATURES=disabled）", false, false],
  ] as const)(
    "AI が%sの環境では、採用案を次に進める AI を出す: %s",
    async (_label, aiFeatures, shown) => {
      connectWithSnapshot([protocolNote()], {
        phase: buildPhaseStep(5, 3),
        timer: { status: "ended", durationMs: 600_000 },
        decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
        carryovers: [
          buildCarryover({ phase: 1, content: "課題" }),
          buildCarryover({ phase: 2, content: "問い" }),
        ],
        outcomePublished: true,
        aiFeatures,
      });
      if (shown) {
        expect(
          await screen.findByRole("region", { name: "採用案を次に進める" }),
        ).toBeInTheDocument();
        expect(
          screen.getByRole("button", { name: "ほかの AI で形にする" }),
        ).toBeInTheDocument();
      } else {
        expect(
          screen.queryByRole("region", { name: "採用案を次に進める" }),
        ).not.toBeInTheDocument();
        expect(
          await screen.findByRole("region", { name: "次の一歩" }),
        ).toBeInTheDocument();
        // 外部 AI へつなぐ「ほかの AI で形にする」と、そこから開く AI のリンクも出さない。
        expect(
          screen.queryByRole("button", { name: "ほかの AI で形にする" }),
        ).not.toBeInTheDocument();
        // 道しるべにも AI の段を出さない。
        expect(
          screen.queryByRole("button", { name: "AI で形にする" }),
        ).not.toBeInTheDocument();
        expect(
          screen
            .queryAllByRole("link")
            .filter((link) =>
              /(chatgpt\.com|claude\.ai|gemini\.google\.com|perplexity\.ai|v0\.app|bolt\.new|stitch\.google\.com|figma\.com|lovable\.dev|gamma\.app|genspark\.ai|canva\.com)/.test(
                link.getAttribute("href") ?? "",
              ),
            ),
        ).toEqual([]);
      }
    },
  );

  it("成果の操作を押しても「次の一歩」と「採用案を次に進める」の欄は1つのまま", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5, 3),
      timer: { status: "ended", durationMs: 600_000 },
      decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
      carryovers: [
        buildCarryover({ phase: 1, content: "課題" }),
        buildCarryover({ phase: 2, content: "問い" }),
      ],
      outcomePublished: true,
    });
    await screen.findAllByRole("region", { name: "次の一歩" });
    await screen.findAllByRole("region", { name: "採用案を次に進める" });
    fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
    expect(
      await screen.findAllByRole("region", { name: "次の一歩" }),
    ).toHaveLength(1);
    expect(
      screen.getAllByRole("region", { name: "採用案を次に進める" }),
    ).toHaveLength(1);
    expect(
      error.mock.calls.some((args) => String(args[0]).includes("same key")),
    ).toBe(false);
    error.mockRestore();
  });
  it("成果画面で読み込んだ次の一歩を、成果をコピーした文の次に試すことに入れる", async () => {
    vi.stubGlobal("fetch", (input: RequestInfo | URL) =>
      Promise.resolve(
        String(input).includes("/follow-through")
          ? Response.json(followThroughResponseFixture())
          : Response.json({}, { status: 404 }),
      ),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5, 3),
      timer: { status: "ended", durationMs: 600_000 },
      decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
      carryovers: [
        buildCarryover({ phase: 1, content: "課題" }),
        buildCarryover({ phase: 2, content: "問い" }),
      ],
      outcomePublished: true,
    });
    await screen.findByText(
      "12月7日(月)になったら、山田が同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く",
    );
    fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain(
      "次に試すこと\n・12月7日(月)になったら、山田が同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く（まだ）\n・佐藤が紙の模型を作って、図書館の前で 3 人に見せる（途中）\n",
    );
  });
});

describe("フリーボードの AI でグループ分け", () => {
  const shared = [
    "電車が混む",
    "昼食が高い",
    "バスが来ない",
    "教科書が高い",
  ].map((content, index) =>
    protocolNote({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${index}`,
      content,
      x: 100 + index * 400,
    }),
  );
  const sent = (socket: FakeWebSocket) =>
    socket.sent.map((raw) => JSON.parse(raw));

  it("道具欄に出し、入っただけでは AI を頼まない。押すと案を頼み、分け方を変えると頼み直し、「これにする」で同じ分け方を送る", async () => {
    const { socket } = connectWithSnapshot(shared, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const tools = screen.getByRole("group", { name: "道具" });
    const button = within(tools).getByRole("button", {
      name: "AI でグループ分け",
    });
    expect(sent(socket).map((m) => m.type)).not.toContain("group:auto:prepare");
    fireEvent.click(button);
    const first = sent(socket).find((m) => m.type === "group:auto:preview");
    expect(first).toEqual({
      type: "group:auto:preview",
      operationId: expect.any(String),
      expectedPhaseRevision: 0,
    });
    act(() =>
      socket.simulateServerMessage({
        type: "group:auto:proposal",
        operationId: first.operationId,
        groups: [
          { name: "移動", noteIds: [shared[0].id, shared[2].id] },
          { name: "お金", noteIds: [shared[1].id, shared[3].id] },
        ],
      }),
    );
    const card = await screen.findByRole("dialog", { name: "グループの案" });
    expect(card).toHaveTextContent("移動");
    fireEvent.click(within(card).getByRole("radio", { name: "大まかに" }));
    const second = sent(socket)
      .filter((m) => m.type === "group:auto:preview")
      .at(-1);
    expect(second.style).toBe("broad");
    act(() =>
      socket.simulateServerMessage({
        type: "group:auto:proposal",
        operationId: second.operationId,
        style: "broad",
        groups: [{ name: "困りごと", noteIds: shared.map((note) => note.id) }],
      }),
    );
    expect(card).toHaveTextContent("困りごと");
    fireEvent.click(within(card).getByRole("button", { name: "これにする" }));
    expect(sent(socket).find((m) => m.type === "group:auto:apply")).toEqual({
      type: "group:auto:apply",
      operationId: expect.any(String),
      expectedPhaseRevision: 0,
      style: "broad",
    });
  });
});

describe("整理のステップの AI でグループ分け", () => {
  const shared = ["電車が混む", "昼食が高い", "バスが来ない"].map(
    (content, index) =>
      protocolNote({
        id: `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${index}`,
        content,
        x: 100 + index * 400,
      }),
  );
  const sentTypes = (socket: FakeWebSocket) =>
    socket.sent.map((raw) => JSON.parse(raw).type as string);

  it.each([
    ["有効", undefined, true],
    ["無効（AI_FEATURES=disabled）", false, false],
  ] as const)(
    "AI が%sの環境で、1-3 の下中央にボタンを出す: %s",
    async (_label, aiFeatures, shown) => {
      const { socket } = connectWithSnapshot(shared, {
        phase: buildPhaseStep(3, 1),
        aiFeatures,
      });
      if (shown) {
        expect(
          await screen.findByRole("button", { name: "AI でグループ分け" }),
        ).toBeInTheDocument();
        expect(sentTypes(socket)).toContain("group:auto:prepare");
      } else {
        expect(
          screen.queryByRole("button", { name: "AI でグループ分け" }),
        ).not.toBeInTheDocument();
        // AI を止めた環境では、準備（本文を AI に送るきっかけ）も頼まない。
        expect(sentTypes(socket)).not.toContain("group:auto:prepare");
      }
    },
  );

  it("1-3 以外のステップでは出さない", () => {
    connectWithSnapshot(shared, { phase: buildPhaseStep(4, 1) });
    expect(
      screen.queryByRole("button", { name: "AI でグループ分け" }),
    ).not.toBeInTheDocument();
  });

  // 押すとまず案を頼み、届いた案のカードで「これにする」を押して初めて当てはめを送る。
  async function chooseAutoGroupProposal(socket: FakeWebSocket) {
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    fireEvent.click(
      await screen.findByRole("button", { name: "AI でグループ分け" }),
    );
    const preview = sent().find(
      (message) => message.type === "group:auto:preview",
    );
    expect(sent().some((m) => m.type === "group:auto:apply")).toBe(false);
    act(() =>
      socket.simulateServerMessage({
        type: "group:auto:proposal",
        operationId: preview.operationId,
        groups: [{ name: "まとめ", noteIds: shared.map((note) => note.id) }],
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "グループの案" }),
    ).toHaveTextContent("まとめ");
    fireEvent.click(screen.getByRole("button", { name: "これにする" }));
    return sent().find((message) => message.type === "group:auto:apply");
  }

  it("当てはめが通ったら、押した人の画面だけ付箋全体が見えるように縮める", async () => {
    const { socket } = connectWithSnapshot(shared, {
      phase: buildPhaseStep(3, 1),
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => new DOMRect(0, 0, 1289, 900),
    });
    const placed = shared.map((note, index) => ({
      ...note,
      x: index * 1200,
      y: 0,
    }));
    // ほかの人の当てはめで付箋が動いても、自分の視点は動かさない。
    const othersOperation = "bbbbbbbb-bbbb-4bbb-8bbb-000000000000";
    act(() =>
      socket.simulateServerMessage({
        type: "notes:moved",
        operationId: othersOperation,
        groups: [],
        groupRevision: 1,
        notes: placed,
      }),
    );
    const cameraBefore = canvas.style.transform;
    act(() =>
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: othersOperation,
        status: "accepted",
      }),
    );
    expect(canvas.style.transform).toBe(cameraBefore);
    // 付箋を寄せて、自分の当てはめで視点が合わせ直されることを見分けられるようにする。
    act(() =>
      socket.simulateServerMessage({
        type: "notes:moved",
        groups: [],
        groupRevision: 2,
        notes: placed.map((note) => ({ ...note, x: note.x / 10 })),
      }),
    );
    const cameraBeforeApply = canvas.style.transform;
    const request = await chooseAutoGroupProposal(socket);
    act(() => {
      socket.simulateServerMessage({
        type: "notes:moved",
        operationId: request.operationId,
        groups: [],
        groupRevision: 3,
        notes: placed.map((note) => ({ ...note, y: 10 })),
      });
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: request.operationId,
        status: "accepted",
      });
    });
    expect(canvas.style.transform).not.toBe(cameraBeforeApply);
    const scale = Number(
      canvas.style.transform.match(/scale\(([^)]+)\)/)?.[1] ?? 1,
    );
    // 横に 2400px 以上広がる付箋を幅 1289 に収めるため、1 倍より小さくする。
    expect(scale).toBeLessThan(1);
  });

  it("押して断られたら、理由を通知する", async () => {
    const { socket } = connectWithSnapshot(shared, {
      phase: buildPhaseStep(3, 1),
    });
    const request = await chooseAutoGroupProposal(socket);
    expect(request).toBeDefined();
    act(() =>
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: request.operationId,
        status: "rejected",
        reason: "AI でグループに分けられませんでした。手で動かしてください。",
      }),
    );
    expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
      "AI でグループに分けられませんでした。手で動かしてください。",
    );
  });
});

describe("フリーボード", () => {
  it("工程を進めずに、右上の「タイマー・投票・決定」から決定するモードに入り、付箋を押して決め、完了して成果を表示できる", async () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    // 工程を前提にした「次にすること」は置かない。
    expect(screen.queryByRole("button", { name: "次にすること" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "決定する" }));
    expect(screen.getByText("決定するモード")).toBeInTheDocument();
    // 決定するモードの間は、書く欄の代わりに決める案内が出る。
    expect(screen.queryByPlaceholderText("付箋を書く")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /採用する.*最初の付箋/ }),
    );
    expectSent(socket, { type: "note:decide", noteId: NOTE_ID });
    expect(socket.sent.some((raw) => raw.includes("phase:next"))).toBe(false);
    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
      }),
    );
    // 決まったら普通の板に戻り、書く欄が戻る。
    expect(screen.queryByText("決定するモード")).toBeNull();
    expect(screen.getByPlaceholderText("付箋を書く")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "完了して成果を表示" }));
    expectSent(socket, { type: "outcome:publish" });
    act(() =>
      socket.simulateServerMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    await finishDecidedCard();
    expect(
      screen.getByRole("heading", { name: "チームで決めた成果" }),
    ).toBeVisible();
    expect(screen.queryByText("決定した課題")).toBeNull();
  });

  it("決めたアイデアは右上の欄で取り消せ、決定するモードと投票モードは同時に入らない", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: { kind: "free" },
      timer: { status: "idle" },
      decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
    });
    const open = () =>
      fireEvent.click(
        screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
      );
    open();
    fireEvent.click(screen.getByRole("button", { name: "決定を取り消す" }));
    expectSent(socket, { type: "decision:clear", noteId: NOTE_ID });
    act(() =>
      socket.simulateServerMessage({
        type: "decision:updated",
        decision: null,
      }),
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
    expect(screen.getByRole("region", { name: "投票パレット" })).toBeVisible();
    open();
    fireEvent.click(screen.getByRole("button", { name: "決定する" }));
    expect(screen.queryByRole("region", { name: "投票パレット" })).toBeNull();
    expect(screen.getByText("決定するモード")).toBeInTheDocument();
  });

  it("フリーボードから進んだ投票・決定は、2軸マップに置かず、書いた場所の付箋のまま見せる", () => {
    connectWithSnapshot([protocolNote({ x: 900, y: 600 })], {
      phase: buildPhaseStep(4, 3),
      boardMode: "free",
    });
    expect(
      screen.queryByTestId("idea-value-feasibility-map-x-scale-bar"),
    ).toBeNull();
    expect(screen.getByTestId(`board-note-${NOTE_ID}`)).not.toHaveAttribute(
      "data-map-x",
    );
    // 通っていない書き出し・共有・2軸評価は、ステップの並びに出さない。
    expect(
      within(screen.getByTestId("phase-step-trail"))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["投票", "決定"]);
  });

  it("フリーボードから進んで決めた後も、通常の部屋と同じ操作で完了して成果を表示できる", async () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: buildPhaseStep(5, 3),
      boardMode: "free",
      timer: { status: "ended", durationMs: 600_000 },
      decision: { phase: 3, noteId: NOTE_ID, decidedBy: USER_ID },
    });
    expect(screen.getByText("アイデアを1件確定済み")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "完了して成果を表示" }));
    expectSent(socket, { type: "outcome:publish" });
    act(() =>
      socket.simulateServerMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    await finishDecidedCard();
    // 成果は決めたアイデアだけで組み立て、課題・問いの欄を空で出さない。
    expect(
      screen.getByRole("heading", { name: "チームで決めた成果" }),
    ).toBeVisible();
    expect(screen.getAllByText("最初の付箋").length).toBeGreaterThan(0);
    expect(screen.queryByText("決定した課題")).toBeNull();
    expect(screen.getByRole("button", { name: "成果をコピー" })).toBeEnabled();
  });

  it("案が 8 枚出ると、キャラが投票を差し出し、押すと右上の欄を開く", () => {
    vi.useFakeTimers();
    try {
      connectWithSnapshot(
        Array.from({ length: 8 }, (_, index) =>
          protocolNote({
            id: `00000000-0000-4000-8000-00000000010${index}`,
            content: `案${index + 1}`,
          }),
        ),
        { phase: { kind: "free" }, timer: { status: "idle" } },
      );
      act(() => vi.advanceTimersByTime(2_000));
      const offer = screen.getByTestId("board-character-bubble");
      expect(offer).toHaveTextContent("案が8枚出たね。そろそろ1つ選ぶ？");
      fireEvent.click(within(offer).getByRole("button", { name: "投票" }));
      const panel = screen.getByRole("dialog", {
        name: "タイマー・投票・決定",
      });
      expect(
        within(panel).getByRole("button", { name: "投票を始める" }),
      ).toBeEnabled();
      expect(screen.queryByTestId("board-character-bubble")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    { label: "付箋が無い", count: 0 },
    { label: "案が 8 枚ある", count: 8 },
  ])(
    "成果から続けたルームでは、$labelときも、キャラが次の道具を差し出さない",
    ({ count }) => {
      vi.useFakeTimers();
      try {
        connectWithSnapshot(
          Array.from({ length: count }, (_, index) =>
            protocolNote({
              id: `00000000-0000-4000-8000-00000000010${index}`,
              content: `案${index + 1}`,
            }),
          ),
          {
            phase: { kind: "free" },
            timer: { status: "idle" },
            continuation: buildRoomContinuation(),
          },
        );
        act(() => vi.advanceTimersByTime(2_000));
        expect(screen.queryByTestId("board-character-bubble")).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("フリーボードに付箋が無いと、キャラが付箋を書くことを差し出す", () => {
    vi.useFakeTimers();
    try {
      connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      act(() => vi.advanceTimersByTime(2_000));
      expect(
        within(screen.getByTestId("board-character-bubble")).getByRole(
          "button",
          { name: "付箋を書く" },
        ),
      ).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("付箋が無いうちは、決定するモードに入れない", () => {
    connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    expect(screen.getByRole("button", { name: "決定する" })).toBeDisabled();
  });

  it("右上の「タイマー・投票・決定」からいつでも投票モードに入り、シールを貼れる。「投票を終える」で抜け、書く欄に戻る", () => {
    const { socket } = connectWithSnapshot([protocolNote()], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    // 左の道具欄には、投票の入口を置かない。
    expect(
      within(screen.getByTestId("canvas-zoom-controls")).queryByRole("button", {
        name: "投票",
      }),
    ).toBeNull();
    expect(screen.queryByTestId("vote-palette-hud")).toBeNull();
    const session = () =>
      fireEvent.click(
        screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
      );

    session();
    fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
    expect(
      screen.getByRole("button", {
        name: "タイマー・投票・決定、05:00、投票中",
      }),
    ).toBeInTheDocument();
    const palette = within(screen.getByTestId("vote-palette-hud")).getByRole(
      "region",
      { name: "投票パレット" },
    );
    // 書く欄は隠れ、アイデアの名前（需要ありそう）のシールが出る。
    expect(screen.queryByTestId("free-board-composer")).toBeNull();
    fireEvent.click(
      within(palette).getByRole("button", {
        name: "客観 需要ありそうシール 残り3票",
      }),
    );
    const card = screen.getByTestId("note-card");
    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => card,
    });
    fireEvent.click(card, { clientX: 150, clientY: 175 });
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:vote-sticker:add"),
    ).toEqual([
      expect.objectContaining({ noteId: NOTE_ID, kind: "objective" }),
    ]);

    fireEvent.click(
      screen.getByRole("button", {
        name: "タイマー・投票・決定、05:00、投票中",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "投票を終える",
      }),
    );
    expect(screen.queryByTestId("vote-palette-hud")).toBeNull();
    expect(screen.getByTestId("free-board-composer")).toBeInTheDocument();
  });

  it("投票モードの抜け口は右上の欄だけで、パレットの横には出さない。閉じた右上のボタンに投票中と出る", () => {
    connectWithSnapshot([protocolNote()], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));

    expect(
      within(screen.getByTestId("vote-palette-hud")).queryByRole("button", {
        name: "投票を終える",
      }),
    ).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "タイマー・投票・決定、05:00、投票中",
      }),
    ).toBeInTheDocument();
  });

  it("ペンを持っていても「投票を始める」でペンを置いて投票に入り、ペンに持ち替えると投票から抜ける", () => {
    connectWithSnapshot([protocolNote()], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const controls = within(screen.getByTestId("canvas-zoom-controls"));
    fireEvent.click(controls.getByRole("button", { name: /ペン/ }));
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
    expect(screen.getByTestId("vote-palette-hud")).toBeInTheDocument();
    fireEvent.click(controls.getByRole("button", { name: /ペン/ }));
    expect(screen.queryByTestId("vote-palette-hud")).toBeNull();
    expect(
      screen.getByRole("toolbar", { name: "ペンの道具" }),
    ).toBeInTheDocument();
  });

  it("ほかのダイアログが開いていてペンを持ち替えられない間は、投票モードに入らない", () => {
    connectWithSnapshot([protocolNote()], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const controls = within(screen.getByTestId("canvas-zoom-controls"));
    fireEvent.click(controls.getByRole("button", { name: /ペン/ }));
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    try {
      fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
    } finally {
      dialog.remove();
    }
    expect(screen.queryByTestId("vote-palette-hud")).toBeNull();
  });

  it("フリーボードの部屋は、投票の工程を外していても決定で票の数を出す", () => {
    connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { count: 1, votedByMe: false, ownCount: 0 },
            objective: { count: 2, votedByMe: false, ownCount: 0 },
          },
        }),
      ],
      {
        phase: { kind: "step", phase: 3, step: 5 },
        boardMode: "free",
        skippedSteps: ["3-4"],
      },
    );
    expect(screen.getByTestId("note-vote-badge")).toBeInTheDocument();
  });

  it("投票モードの外では、票の入った付箋に票の数を出す", () => {
    connectWithSnapshot(
      [
        protocolNote({
          dotVotes: {
            subjective: { count: 1, votedByMe: false, ownCount: 0 },
            objective: { count: 2, votedByMe: false, ownCount: 0 },
          },
        }),
      ],
      { phase: { kind: "free" }, timer: { status: "idle" } },
    );
    expect(screen.getByTestId("note-vote-badge")).toBeInTheDocument();
  });

  it("フリーボードで書くと、自分の画面に見えている所を添えて送り、アプリがその中に置く", () => {
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const viewport = document.querySelector<HTMLElement>(
      ".personal-canvas-scroller",
    );
    if (!viewport) throw new Error("盤面が見つかりません。");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1440, 900);
    submitPrivateNote("駅前で朝市");
    const created = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "note:create");
    expect(created).toMatchObject({
      content: "駅前で朝市",
      placementArea: {
        x: expect.any(Number),
        y: expect.any(Number),
        width: expect.any(Number),
        height: expect.any(Number),
      },
    });
    expect(created.placementArea.width).toBeGreaterThan(0);
  });

  it("盤面の下の欄に書いて Enter で、本文つきの付箋の作成を送り、つながっていない間は送れない", () => {
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const composer = submitPrivateNote("駅前で朝市");
    expectSent(socket, { type: "note:create", content: "駅前で朝市" });
    expect(composer).toHaveValue("");

    act(() => socket.simulateUnexpectedClose());
    fireEvent.change(composer, { target: { value: "まだ" } });
    expect(screen.getByRole("button", { name: "板に出す" })).toBeDisabled();
  });

  it("置いた図形を元に戻した後のやり直すボタンは、移動ではなくやり直すと名乗る", () => {
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    fireEvent.click(screen.getByRole("button", { name: "図形" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 120, clientY: 90 });
    const added = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "shape:add");
    act(() =>
      socket.simulateServerMessage({
        type: "shape:added",
        shape: { ...added.shape, authorId: USER_ID, z: 1 },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "元に戻す" }));
    act(() =>
      socket.simulateServerMessage({
        type: "shape:deleted",
        shapeIds: [added.shape.id],
      }),
    );
    expect(screen.getByRole("button", { name: "やり直す" })).toBeEnabled();
  });

  it("ペンを選ぶと書く欄の代わりにペンの道具が出て、描き終えた線を送る。届いた線は板に描く", () => {
    const line = {
      id: "99999999-9999-4999-8999-999999999999",
      authorId: OTHER_USER_ID,
      color: "red" as const,
      width: 2 as const,
      points: [0, 0, 50, 50],
    };
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    act(() =>
      socket.simulateServerMessage({ type: "stroke:added", stroke: line }),
    );
    expect(screen.getAllByTestId("board-stroke")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "ペン" }));
    expect(screen.queryByRole("textbox", { name: "付箋を書く" })).toBeNull();
    expect(screen.getByRole("toolbar", { name: "ペンの道具" })).toBeVisible();

    const surface = screen.getByTestId("pen-surface");
    surface.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 150,
      clientY: 140,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 200,
      clientY: 180,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 200, clientY: 180 });
    const added = socket.sent
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === "stroke:add");
    expect(added).toHaveLength(1);
    expect(added[0].stroke).toMatchObject({ color: "black", width: 4 });
    expect(added[0].stroke.points.length).toBeGreaterThanOrEqual(4);
  });

  it("選んだ色で描いて送り、取り消しは描いた順の新しいほうから 1 本ずつ消す。つながっていない間は描けない", () => {
    const mine = {
      id: "88888888-8888-4888-8888-888888888888",
      authorId: USER_ID,
      color: "black" as const,
      width: 4 as const,
      points: [0, 0, 50, 50],
    };
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    act(() =>
      socket.simulateServerMessage({ type: "stroke:added", stroke: mine }),
    );
    fireEvent.click(screen.getByRole("button", { name: "ペン" }));
    fireEvent.click(screen.getByRole("button", { name: "赤" }));
    const surface = screen.getByTestId("pen-surface");
    surface.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 180,
      clientY: 160,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 180, clientY: 160 });
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    expect(
      sent().filter((message) => message.type === "stroke:add")[0].stroke,
    ).toMatchObject({ color: "red" });

    const drawnId = sent().filter((message) => message.type === "stroke:add")[0]
      .stroke.id;
    const undo = screen.getByRole("button", { name: "ペンの操作を取り消す" });
    fireEvent.click(undo);
    fireEvent.click(undo);
    fireEvent.click(undo);
    // この画面で描いた線を先に消し、次に、入る前から板にある自分の最後の線を消す。それより前は戻さない。
    expect(sent().filter((message) => message.type === "stroke:erase")).toEqual(
      [
        { type: "stroke:erase", strokeIds: [drawnId] },
        { type: "stroke:erase", strokeIds: [mine.id] },
      ],
    );

    act(() => socket.simulateUnexpectedClose());
    fireEvent.pointerDown(screen.getByTestId("pen-surface"), {
      pointerId: 2,
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(screen.getByTestId("pen-surface"), {
      pointerId: 2,
      clientX: 180,
      clientY: 160,
    });
    fireEvent.pointerUp(screen.getByTestId("pen-surface"), {
      pointerId: 2,
      clientX: 180,
      clientY: 160,
    });
    expect(
      sent().filter((message) => message.type === "stroke:add"),
    ).toHaveLength(1);
  });

  it("消しゴムでなぞった線はその場で薄くなり、離すとまとめて 1 回で消え、1 回の取り消しで全部戻る", () => {
    const lines = [
      "77777777-7777-4777-8777-777777777771",
      "77777777-7777-4777-8777-777777777772",
    ].map((id, index) => ({
      id,
      authorId: OTHER_USER_ID,
      color: "blue" as const,
      width: 4 as const,
      points: [0, 100 + index * 40, 400, 100 + index * 40],
    }));
    const { socket } = connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    for (const line of lines)
      act(() =>
        socket.simulateServerMessage({ type: "stroke:added", stroke: line }),
      );
    fireEvent.click(screen.getByRole("button", { name: "ペン" }));
    fireEvent.click(screen.getByRole("button", { name: "消しゴム" }));
    const surface = screen.getByTestId("pen-surface");
    surface.getBoundingClientRect = () => new DOMRect(0, 0, 800, 800);
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    const strokePath = (id: string) =>
      screen
        .getAllByTestId("board-stroke")
        .find((path) => path.getAttribute("data-stroke-id") === id);

    // 2 本を縦に横切る。
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 0,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 200,
      clientY: 800,
    });
    const marks = screen.getByTestId("eraser-marks").textContent ?? "";
    for (const line of lines) {
      expect(marks).toContain(line.id);
      expect(strokePath(line.id)).toBeDefined();
    }
    expect(sent().some((message) => message.type === "stroke:erase")).toBe(
      false,
    );

    fireEvent.pointerUp(surface, { pointerId: 1 });
    const erases = sent().filter((message) => message.type === "stroke:erase");
    expect(erases).toHaveLength(1);
    expect([...erases[0].strokeIds].sort()).toEqual(
      lines.map((line) => line.id).sort(),
    );
    for (const line of lines)
      act(() =>
        socket.simulateServerMessage({
          type: "stroke:deleted",
          strokeId: line.id,
        }),
      );
    expect(screen.queryAllByTestId("board-stroke")).toHaveLength(0);

    fireEvent.click(
      screen.getByRole("button", { name: "ペンの操作を取り消す" }),
    );
    const restores = sent().filter(
      (message) => message.type === "stroke:restore",
    );
    expect(restores).toHaveLength(1);
    expect([...restores[0].strokeIds].sort()).toEqual(
      lines.map((line) => line.id).sort(),
    );
  });

  // フリーボードにはタイマーが無く、いつも止まった（idle）ままになる。止まったタイマーで
  // 板の操作を止める流れの決まりを当てると、付箋を動かせなくなる（12/8 の指摘）。
  describe("キーボードだけで枝を足す・たどる", () => {
    const pressNote = (index: number) => {
      const surface = within(
        screen.getAllByTestId("note-card")[index],
      ).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(surface, { pointerId: 1, button: 0, buttons: 1 });
      fireEvent.pointerUp(surface, { pointerId: 1 });
    };
    // 選んだ付箋のキーは、その付箋の打ち始めを待つ欄が受ける。
    const keyOnSelected = (key: string) => {
      const target = document.activeElement;
      if (!(target instanceof HTMLElement))
        throw new Error("付箋が選ばれていません");
      fireEvent.keyDown(target, { key });
    };
    const draft = () => screen.getByRole("textbox", { name: "枝の先に書く" });
    const growsSent = (socket: FakeWebSocket) =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "branch:grow");
    const arrive = (
      socket: FakeWebSocket,
      operationId: string,
      parentId = NOTE_ID,
    ) =>
      act(() => {
        socket.simulateServerMessage({
          type: "note:inserted",
          note: protocolNote({
            id: TARGET_NOTE_ID,
            content: "子",
            x: 700,
            y: 300,
          }),
          operationId,
        });
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId, childId: TARGET_NOTE_ID },
        });
      });
    const free = () =>
      connectWithSnapshot(
        [protocolNote({ authorId: OTHER_USER_ID, x: 400, y: 300 })],
        { phase: { kind: "free" }, timer: { status: "idle" } },
      );

    it("選んだ付箋の Tab で、その場に子の書きかけを出し、Enter で送る。断られたら書いた文を添えて知らせる", () => {
      const { socket } = free();
      pressNote(0);
      keyOnSelected("Tab");
      expect(draft()).toHaveFocus();
      fireEvent.change(draft(), { target: { value: "食べ物" } });
      fireEvent.keyDown(draft(), { key: "Enter" });
      expectSent(socket, {
        type: "branch:grow",
        parentId: NOTE_ID,
        content: "食べ物",
      });
      const [grow] = growsSent(socket);
      act(() =>
        socket.simulateServerMessage({
          type: "error",
          code: "forbidden",
          message: "この付箋から枝を伸ばせません。",
          operationId: grow.operationId,
        }),
      );
      expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
        "食べ物",
      );
    });

    it("書きかけの Tab で子へ進み、子が届く前に書いた孫は、届いてから子の下へ送る", () => {
      const { socket } = free();
      pressNote(0);
      keyOnSelected("Tab");
      fireEvent.change(draft(), { target: { value: "子" } });
      fireEvent.keyDown(draft(), { key: "Tab" });
      fireEvent.change(draft(), { target: { value: "孫" } });
      fireEvent.keyDown(draft(), { key: "Enter" });
      expect(growsSent(socket)).toHaveLength(1);
      arrive(socket, growsSent(socket)[0].operationId);
      expect(growsSent(socket).at(-1)).toMatchObject({
        parentId: TARGET_NOTE_ID,
        content: "孫",
      });
    });

    it("子が届く前に書いた孫は、子が断られたら、捨てた文も添えて知らせる", () => {
      const { socket } = free();
      pressNote(0);
      keyOnSelected("Tab");
      fireEvent.change(draft(), { target: { value: "屋台" } });
      fireEvent.keyDown(draft(), { key: "Tab" });
      fireEvent.change(draft(), { target: { value: "焼きそば" } });
      fireEvent.keyDown(draft(), { key: "Escape" });
      const [grow] = growsSent(socket);
      act(() =>
        socket.simulateServerMessage({
          type: "error",
          code: "forbidden",
          message: "この付箋から枝を伸ばせません。",
          operationId: grow.operationId,
        }),
      );
      const notice = screen.getByTestId("board-failure-notice");
      expect(notice).toHaveTextContent("屋台");
      expect(notice).toHaveTextContent("焼きそば");
    });

    it("子を書いている途中に親が断られたら、親の文を知らせ、書いている子の文は残す", () => {
      const { socket } = free();
      pressNote(0);
      keyOnSelected("Tab");
      fireEvent.change(draft(), { target: { value: "屋台" } });
      fireEvent.keyDown(draft(), { key: "Tab" });
      fireEvent.change(draft(), { target: { value: "焼きそ" } });
      const [grow] = growsSent(socket);
      act(() =>
        socket.simulateServerMessage({
          type: "error",
          code: "forbidden",
          message: "この付箋から枝を伸ばせません。",
          operationId: grow.operationId,
        }),
      );
      expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
        "屋台",
      );
      expect(draft()).toHaveValue("焼きそ");
    });

    describe("送って返事の前に回線が切れる", () => {
      const root = () => protocolNote({ x: 400, y: 300 });
      const child = () =>
        protocolNote({ id: TARGET_NOTE_ID, content: "屋台", x: 700, y: 300 });
      // 「屋台」を送って切れ、saved の板でつなぎ直す。
      async function reconnect(
        key: "Tab" | "Enter" | "Escape",
        next: string,
        saved: boolean,
        confirmNext = false,
      ) {
        const { socket } = connectWithSnapshot([root()], {
          phase: { kind: "free" },
          timer: { status: "idle" },
        });
        pressNote(0);
        keyOnSelected("Tab");
        fireEvent.change(draft(), { target: { value: "屋台" } });
        fireEvent.keyDown(draft(), { key });
        expect(growsSent(socket)).toHaveLength(1);
        if (next) fireEvent.change(draft(), { target: { value: next } });
        if (confirmNext) fireEvent.keyDown(draft(), { key: "Escape" });
        vi.useFakeTimers();
        act(() => socket.simulateUnexpectedClose());
        act(() => vi.advanceTimersByTime(10_000));
        const again = FakeWebSocket.instances.at(-1);
        if (!again || again === socket) throw new Error("つなぎ直していません");
        act(() => again.simulateOpen());
        // 偽の時計のまま非同期の act を呼ぶと、後のテストの act まで止まる。
        vi.useRealTimers();
        await act(async () =>
          again.simulateServerMessage({
            type: "snapshot",
            moveProtocolVersion: 1,
            noteCreateProtocolVersion: 1,
            phaseRevision: 0,
            notes: saved ? [root(), child()] : [root()],
            branches: saved
              ? [{ parentId: NOTE_ID, childId: TARGET_NOTE_ID }]
              : [],
            members: [],
            phase: { kind: "free" },
            sharing: null,
            decision: null,
            outcomePublished: false,
            carryovers: [],
            completedVoterIds: [],
            timer: { status: "idle" },
            serverNow: Date.now(),
          }),
        );
        return again;
      }
      afterEach(() => vi.useRealTimers());

      it.each(["Tab", "Enter", "Escape"] as const)(
        "%s で送った文が付箋になっていなければ、その文を知らせる",
        async (key) => {
          await reconnect(key, "", false);
          expect(screen.getByTestId("board-failure-notice")).toHaveTextContent(
            "屋台",
          );
        },
      );

      it("付箋になっていなくても、書いている途中の子の文は残す", async () => {
        await reconnect("Tab", "焼きそ", false);
        expect(draft()).toHaveValue("焼きそ");
      });

      it("付箋になっていれば知らせず、書いている途中の子をその付箋の下へ送る", async () => {
        const socket = await reconnect("Tab", "焼きそ", true);
        expect(screen.queryByTestId("board-failure-notice")).toBeNull();
        expect(draft()).toHaveValue("焼きそ");
        fireEvent.keyDown(draft(), { key: "Escape" });
        expect(growsSent(socket)).toMatchObject([
          { parentId: TARGET_NOTE_ID, content: "焼きそ" },
        ]);
      });

      it("付箋になっていれば、確定して待っていた子もその付箋の下へ送る", async () => {
        const socket = await reconnect("Tab", "焼きそば", true, true);
        expect(growsSent(socket)).toMatchObject([
          { parentId: TARGET_NOTE_ID, content: "焼きそば" },
        ]);
        expect(screen.queryByTestId("board-failure-notice")).toBeNull();
      });
    });

    it("投票モードの間は、選んだ付箋の Tab・Enter で書きかけを出さない", () => {
      free();
      fireEvent.click(
        screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
      );
      fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
      pressNote(0);
      expect(screen.getAllByTestId("note-card")[0]).toHaveAttribute(
        "data-selected",
        "true",
      );
      keyOnSelected("Tab");
      keyOnSelected("Enter");
      expect(
        screen.queryByRole("textbox", { name: "枝の先に書く" }),
      ).not.toBeInTheDocument();
    });

    it("空の書きかけの Esc は捨てて、元の付箋を選び直す", () => {
      const { socket } = free();
      pressNote(0);
      keyOnSelected("Enter");
      fireEvent.keyDown(draft(), { key: "Escape" });
      expect(
        screen.queryByRole("textbox", { name: "枝の先に書く" }),
      ).not.toBeInTheDocument();
      expect(growsSent(socket)).toEqual([]);
      expect(screen.getAllByTestId("note-card")[0]).toHaveAttribute(
        "data-selected",
        "true",
      );
    });

    it("選んだ付箋の矢印で、枝をたどって選び直す", () => {
      const { socket } = connectWithSnapshot(
        [
          protocolNote({ authorId: OTHER_USER_ID, x: 400, y: 300 }),
          protocolNote({
            id: TARGET_NOTE_ID,
            authorId: OTHER_USER_ID,
            content: "だれの課題",
            x: 700,
            y: 300,
          }),
        ],
        { phase: { kind: "free" }, timer: { status: "idle" } },
      );
      act(() =>
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
        }),
      );
      pressNote(0);
      keyOnSelected("ArrowRight");
      const cards = screen.getAllByTestId("note-card");
      expect(cards[1]).toHaveAttribute("data-selected", "true");
      keyOnSelected("ArrowLeft");
      expect(cards[0]).toHaveAttribute("data-selected", "true");
    });

    it("選んだ付箋の端の＋で子の書きかけを出す。選んだ付箋の操作の列には、枝を伸ばすを置かない", () => {
      free();
      pressNote(0);
      expect(
        within(screen.getByRole("toolbar", { name: "選んだ付箋" })).queryByRole(
          "button",
          { name: "枝を伸ばす" },
        ),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
      expect(draft()).toHaveFocus();
    });
  });

  describe("マインドマップで作った部屋", () => {
    afterEach(() => sessionStorage.clear());
    const creates = (socket: FakeWebSocket) =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:create");

    it("フリーボードが始まると、テーマを真ん中の付箋に置き、その右に子の書きかけを開く", () => {
      savePendingMindMapCenter(ROOM_ID);
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
        roomName: "新しい機能",
      });
      const [create] = creates(socket);
      expect(create).toMatchObject({ content: "新しい機能" });
      act(() =>
        socket.simulateServerMessage({
          type: "note:inserted",
          note: protocolNote({ content: "新しい機能", x: 0, y: 0 }),
          operationId: create.operationId,
        }),
      );
      expect(
        screen.getByRole("textbox", { name: "枝の先に書く" }),
      ).toHaveFocus();
      act(() => socket.simulateUnexpectedClose());
      expect(peekPendingMindMapCenter(ROOM_ID)).toBe(false);
    });

    it("自動で置いたテーマの付箋は、元に戻すで消さない", () => {
      savePendingMindMapCenter(ROOM_ID);
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
        roomName: "新しい機能",
        boardMode: "free",
        boardFeatures: { pen: true, autoLayout: true },
      });
      const [create] = creates(socket);
      act(() =>
        socket.simulateServerMessage({
          type: "note:inserted",
          note: protocolNote({ content: "新しい機能", x: 0, y: 0 }),
          operationId: create.operationId,
        }),
      );
      fireEvent.keyDown(screen.getByTestId("board-scroller"), {
        key: "z",
        ctrlKey: true,
      });
      expect(
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "note:delete"),
      ).toEqual([]);
    });

    it("板に付箋がもうあるときは、真ん中の付箋を足さない", () => {
      savePendingMindMapCenter(ROOM_ID);
      const { socket } = connectWithSnapshot([protocolNote()], {
        phase: { kind: "free" },
        timer: { status: "idle" },
        roomName: "新しい機能",
      });
      expect(creates(socket)).toEqual([]);
      expect(peekPendingMindMapCenter(ROOM_ID)).toBe(false);
    });

    it("流れに沿う進め方で始めた部屋では控えを捨て、後でフリーボードになっても置かない", () => {
      savePendingMindMapCenter(ROOM_ID);
      connectWithSnapshot([], { roomName: "新しい機能" });
      expect(peekPendingMindMapCenter(ROOM_ID)).toBe(false);
    });

    it("枝の形で自動に並べる部屋では、子を親の右に置き、親を子の真ん中に合わせる。保存した位置は送り直さない", () => {
      const { socket } = connectWithSnapshot(
        [
          protocolNote({ x: 400, y: 300 }),
          protocolNote({ id: TARGET_NOTE_ID, x: 2000, y: 2000 }),
        ],
        {
          phase: { kind: "free" },
          timer: { status: "idle" },
          boardMode: "free",
          boardFeatures: { pen: true, autoLayout: true },
        },
      );
      act(() =>
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
        }),
      );
      const child = screen.getByTestId(`board-note-${TARGET_NOTE_ID}`);
      expect(child.style.left).toBe(`${400 + NOTE_WIDTH + MIND_MAP_GAP_X}px`);
      expect(child.style.top).toBe("300px");
      expect(socket.sent.map((raw) => JSON.parse(raw).type)).not.toContain(
        "note:place",
      );
    });

    it("並べる部屋で子の書きかけを開くと、兄弟の最後に場所を取り、親が真ん中に来るよう子を上へ寄せる", () => {
      const { socket } = connectWithSnapshot(
        [
          protocolNote({ x: 400, y: 300 }),
          protocolNote({ id: TARGET_NOTE_ID, x: 2000, y: 2000 }),
        ],
        {
          phase: { kind: "free" },
          timer: { status: "idle" },
          boardMode: "free",
          boardFeatures: { pen: true, autoLayout: true },
        },
      );
      act(() =>
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
        }),
      );
      const child = screen.getByTestId(`board-note-${TARGET_NOTE_ID}`);
      expect(child.style.top).toBe("300px");
      const parentSurface = within(
        screen.getByTestId(`board-note-${NOTE_ID}`),
      ).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(parentSurface, {
        pointerId: 1,
        button: 0,
        buttons: 1,
      });
      fireEvent.pointerUp(parentSurface, { pointerId: 1 });
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Tab" });
      const draft = screen.getByRole("textbox", { name: "枝の先に書く" });
      const draftBox = draft.closest<HTMLElement>("[style*='left']");
      expect(Number.parseFloat(child.style.top)).toBeLessThan(300);
      expect(Number.parseFloat(draftBox?.style.top ?? "0")).toBeGreaterThan(
        Number.parseFloat(child.style.top),
      );
      expect(draftBox?.style.left).toBe(child.style.left);
    });

    it("並べる部屋で書きかけを確定したら、届くまでも届いた後も、足した付箋を同じ場所に出し続ける", () => {
      const { socket } = connectWithSnapshot(
        [protocolNote({ x: 400, y: 300 })],
        {
          phase: { kind: "free" },
          timer: { status: "idle" },
          boardMode: "free",
          boardFeatures: { pen: true, autoLayout: true },
        },
      );
      const parentSurface = within(
        screen.getByTestId(`board-note-${NOTE_ID}`),
      ).getByRole("button", { name: "付箋" });
      fireEvent.pointerDown(parentSurface, {
        pointerId: 1,
        button: 0,
        buttons: 1,
      });
      fireEvent.pointerUp(parentSurface, { pointerId: 1 });
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Tab" });
      const draft = screen.getByRole("textbox", { name: "枝の先に書く" });
      const draftBox = draft.closest<HTMLElement>("[style*='left']");
      const at = { left: draftBox?.style.left, top: draftBox?.style.top };
      fireEvent.change(draft, { target: { value: "屋台" } });
      fireEvent.keyDown(draft, { key: "Escape" });
      // 返事が届く前も、書きかけのあった場所に書いた文の付箋を出しておく（1 こまも消さない）。
      const pending = screen.getByTestId("branch-pending-note");
      expect(pending).toHaveTextContent("屋台");
      expect({ left: pending.style.left, top: pending.style.top }).toEqual(at);
      expect(
        document.querySelector(`[data-branch-child="branch-draft:1"]`),
      ).not.toBeNull();
      const grow = socket.sent
        .map((raw) => JSON.parse(raw))
        .find((message) => message.type === "branch:grow");
      // 付箋と枝は別々に届く。付箋だけ届いた間も、枝の先の場所に出す（サーバーの置いた場所に跳ばない）。
      act(() =>
        socket.simulateServerMessage({
          type: "note:inserted",
          note: protocolNote({
            id: TARGET_NOTE_ID,
            content: "屋台",
            x: 2000,
            y: 2000,
          }),
          operationId: grow.operationId,
        }),
      );
      const arrived = screen.getByTestId(`board-note-${TARGET_NOTE_ID}`);
      expect({ left: arrived.style.left, top: arrived.style.top }).toEqual(at);
      expect(screen.queryByTestId("branch-pending-note")).toBeNull();
      act(() =>
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
        }),
      );
      expect(screen.getByTestId(`board-note-${TARGET_NOTE_ID}`)).toBe(arrived);
      expect({ left: arrived.style.left, top: arrived.style.top }).toEqual(at);
    });

    it("並べる部屋の根は左の＋からも枝を伸ばせ、足した付箋は根の左に出て、届いた後も左のまま", () => {
      const { socket } = connectWithSnapshot(
        [protocolNote({ x: 400, y: 300 })],
        {
          phase: { kind: "free" },
          timer: { status: "idle" },
          boardMode: "free",
          boardFeatures: { pen: true, autoLayout: true },
        },
      );
      const root = screen.getByTestId(`board-note-${NOTE_ID}`);
      fireEvent.pointerDown(
        within(root).getByRole("button", { name: "付箋" }),
        {
          pointerId: 1,
          button: 0,
          buttons: 1,
        },
      );
      fireEvent.pointerUp(within(root).getByRole("button", { name: "付箋" }), {
        pointerId: 1,
      });
      fireEvent.click(
        within(root).getByRole("button", { name: "左へ枝を伸ばす" }),
      );
      const draft = screen.getByRole("textbox", { name: "枝の先に書く" });
      const draftBox = draft.closest<HTMLElement>("[style*='left']");
      const rootLeft = Number.parseFloat(root.style.left);
      expect(Number.parseFloat(draftBox?.style.left ?? "0")).toBeLessThan(
        rootLeft,
      );
      const at = { left: draftBox?.style.left, top: draftBox?.style.top };
      fireEvent.change(draft, { target: { value: "左の枝" } });
      fireEvent.keyDown(draft, { key: "Escape" });
      const grow = socket.sent
        .map((raw) => JSON.parse(raw))
        .find((message) => message.type === "branch:grow");
      expect(grow).toMatchObject({
        parentId: NOTE_ID,
        content: "左の枝",
        side: "left",
      });
      act(() => {
        socket.simulateServerMessage({
          type: "note:inserted",
          note: protocolNote({
            id: TARGET_NOTE_ID,
            content: "左の枝",
            x: 2000,
            y: 2000,
          }),
          operationId: grow.operationId,
        });
        socket.simulateServerMessage({
          type: "branch:sided",
          childId: TARGET_NOTE_ID,
          side: "left",
        });
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
        });
      });
      const arrived = screen.getByTestId(`board-note-${TARGET_NOTE_ID}`);
      expect({ left: arrived.style.left, top: arrived.style.top }).toEqual(at);
    });

    describe("並べる部屋で枝が外れて根になる付箋", () => {
      const mapRoom = () => {
        const result = connectWithSnapshot(
          [
            protocolNote({ x: 400, y: 300 }),
            protocolNote({ id: TARGET_NOTE_ID, x: 2000, y: 2000 }),
          ],
          {
            phase: { kind: "free" },
            timer: { status: "idle" },
            boardMode: "free",
            boardFeatures: { pen: true, autoLayout: true },
          },
        );
        act(() =>
          result.socket.simulateServerMessage({
            type: "branch:added",
            branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
          }),
        );
        return result;
      };
      const select = (id: string) => {
        const surface = within(
          screen.getByTestId(`board-note-${id}`),
        ).getByRole("button", { name: "付箋" });
        fireEvent.pointerDown(surface, { pointerId: 1, button: 0, buttons: 1 });
        fireEvent.pointerUp(surface, { pointerId: 1 });
      };
      const sentTypes = (socket: FakeWebSocket) =>
        socket.sent.map((raw) => JSON.parse(raw));
      const shownAt = { x: 400 + NOTE_WIDTH + MIND_MAP_GAP_X, y: 300 };

      it("枝を外すと、今見えている所に置いてから外す（保存した位置へ飛ばない）", () => {
        const { socket } = mapRoom();
        select(TARGET_NOTE_ID);
        fireEvent.click(screen.getByRole("button", { name: "枝を外す" }));
        const sent = sentTypes(socket);
        const move = sent.findIndex(
          (message) =>
            message.type === "note:move" && message.noteId === TARGET_NOTE_ID,
        );
        const disconnect = sent.findIndex(
          (message) => message.type === "branch:disconnect",
        );
        expect(sent[move]).toMatchObject(shownAt);
        expect(move).toBeGreaterThanOrEqual(0);
        expect(move).toBeLessThan(disconnect);
      });

      it("親を消すと、残る子を今見えている所に置いてから消す", () => {
        const { socket } = mapRoom();
        select(NOTE_ID);
        fireEvent.click(screen.getByRole("button", { name: "付箋を消す" }));
        const sent = sentTypes(socket);
        const move = sent.findIndex(
          (message) =>
            message.type === "note:move" && message.noteId === TARGET_NOTE_ID,
        );
        const remove = sent.findIndex(
          (message) =>
            message.type === "note:delete" && message.noteId === NOTE_ID,
        );
        expect(sent[move]).toMatchObject(shownAt);
        expect(remove).toBeGreaterThan(move);
      });
    });

    describe("並べる部屋で付箋を掴んで動かす", () => {
      const SECOND_ID = "12121212-1212-4212-8212-121212121212";
      const GRANDCHILD_ID = "13131313-1313-4313-8313-131313131313";
      const mapWithBranches = () => {
        const result = connectWithSnapshot(
          [
            protocolNote({ x: 400, y: 300 }),
            protocolNote({ id: TARGET_NOTE_ID, x: 2000, y: 2000 }),
            protocolNote({ id: SECOND_ID, x: 2000, y: 2400 }),
            protocolNote({ id: GRANDCHILD_ID, x: 2000, y: 2800 }),
          ],
          {
            phase: { kind: "free" },
            timer: { status: "idle" },
            boardMode: "free",
            boardFeatures: { pen: true, autoLayout: true },
          },
        );
        for (const [parentId, childId] of [
          [NOTE_ID, TARGET_NOTE_ID],
          [NOTE_ID, SECOND_ID],
          [TARGET_NOTE_ID, GRANDCHILD_ID],
        ])
          act(() =>
            result.socket.simulateServerMessage({
              type: "branch:added",
              branch: { parentId, childId },
            }),
          );
        screen.getByTestId("board-scroller").getBoundingClientRect = () =>
          new DOMRect(0, 0, 800, 600);
        return result;
      };
      const at = (id: string) => {
        const element = screen.getByTestId(`board-note-${id}`);
        return {
          x: Number.parseFloat(element.style.left),
          y: Number.parseFloat(element.style.top),
        };
      };
      const grab = (id: string) => {
        const surface = within(
          screen.getByTestId(`board-note-${id}`),
        ).getByRole("button", { name: "付箋" });
        fireEvent.pointerDown(surface, {
          pointerId: 7,
          button: 0,
          buttons: 1,
          clientX: 100,
          clientY: 100,
        });
        return {
          // 途中位置は次の描画の時に盤面へ届くので、1 こま待つ。
          move: async (dx: number, dy: number) => {
            for (const step of [0.5, 1])
              fireEvent.pointerMove(surface, {
                pointerId: 7,
                buttons: 1,
                clientX: 100 + dx * step,
                clientY: 100 + dy * step,
              });
            await act(
              () => new Promise((resolve) => requestAnimationFrame(resolve)),
            );
          },
          drop: (dx: number, dy: number) =>
            fireEvent.pointerUp(screen.getByTestId("board-scroller"), {
              pointerId: 7,
              clientX: 100 + dx,
              clientY: 100 + dy,
            }),
        };
      };
      const connects = (socket: FakeWebSocket) =>
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "branch:connect");

      it("子を掴むと、孫ごと掴んだ所へついてきて、兄弟の下へ離すと最後への並べ替えを送る", async () => {
        const { socket } = mapWithBranches();
        const before = at(TARGET_NOTE_ID);
        const grandchild = at(GRANDCHILD_ID);
        const second = at(SECOND_ID);
        const hand = grab(TARGET_NOTE_ID);
        const dy = second.y - before.y + 60;
        await hand.move(10, dy);
        expect(at(TARGET_NOTE_ID)).toEqual({
          x: before.x + 10,
          y: before.y + dy,
        });
        expect(at(GRANDCHILD_ID)).toEqual({
          x: grandchild.x + 10,
          y: grandchild.y + dy,
        });
        expect(screen.getByTestId("mind-map-insert-line")).toBeInTheDocument();
        hand.drop(10, dy);
        expect(screen.queryByTestId("mind-map-insert-line")).toBeNull();
        expect(connects(socket)).toEqual([
          {
            type: "branch:connect",
            parentId: NOTE_ID,
            childId: TARGET_NOTE_ID,
            beforeChildId: null,
          },
        ]);
        // 応答を待たずに新しい並びへ移る（元の場所へ戻りかけない）。
        expect(at(SECOND_ID).y).toBe(before.y);
        expect(at(TARGET_NOTE_ID).y).toBeGreaterThan(at(SECOND_ID).y);
        // 届いた枝で置き換えても同じ並び。
        act(() =>
          socket.simulateServerMessage({
            type: "branch:reordered",
            childId: TARGET_NOTE_ID,
            beforeChildId: null,
          }),
        );
        expect(at(TARGET_NOTE_ID).y).toBeGreaterThan(at(SECOND_ID).y);
      });

      it("並べ替えた後の Ctrl/⌘+Z で元の位置へ戻し、Shift を足すとやり直す", async () => {
        const { socket } = mapWithBranches();
        const before = at(TARGET_NOTE_ID);
        const dy = at(SECOND_ID).y - before.y + 60;
        const hand = grab(TARGET_NOTE_ID);
        await hand.move(10, dy);
        hand.drop(10, dy);
        const scroller = screen.getByTestId("board-scroller");
        fireEvent.keyDown(scroller, { key: "z", ctrlKey: true });
        expect(connects(socket).at(-1)).toEqual({
          type: "branch:connect",
          parentId: NOTE_ID,
          childId: TARGET_NOTE_ID,
          beforeChildId: SECOND_ID,
        });
        // 戻した結果が届くまでは、次を送らない。
        expect(screen.getByRole("button", { name: "やり直す" })).toBeDisabled();
        act(() =>
          socket.simulateServerMessage({
            type: "branch:reordered",
            childId: TARGET_NOTE_ID,
            beforeChildId: SECOND_ID,
          }),
        );
        // やり直すボタンは、移動ではなくマインドマップの操作をやり直すと名乗る。
        expect(screen.getByRole("button", { name: "やり直す" })).toBeEnabled();
        fireEvent.keyDown(scroller, {
          key: "z",
          metaKey: true,
          shiftKey: true,
        });
        expect(connects(socket).at(-1)).toEqual({
          type: "branch:connect",
          parentId: NOTE_ID,
          childId: TARGET_NOTE_ID,
          beforeChildId: null,
        });
        expect(connects(socket)).toHaveLength(3);
      });

      it("戻した後に別の付箋をつなぎ直したら、やり直すは押せない", async () => {
        const { socket } = mapWithBranches();
        const before = at(TARGET_NOTE_ID);
        const dy = at(SECOND_ID).y - before.y + 60;
        const hand = grab(TARGET_NOTE_ID);
        await hand.move(10, dy);
        hand.drop(10, dy);
        fireEvent.keyDown(screen.getByTestId("board-scroller"), {
          key: "z",
          ctrlKey: true,
        });
        act(() =>
          socket.simulateServerMessage({
            type: "branch:reordered",
            childId: TARGET_NOTE_ID,
            beforeChildId: SECOND_ID,
          }),
        );
        expect(screen.getByRole("button", { name: "やり直す" })).toBeEnabled();
        const other = grab(SECOND_ID);
        const up = at(TARGET_NOTE_ID).y - at(SECOND_ID).y - 20;
        await other.move(10, up);
        other.drop(10, up);
        expect(connects(socket).at(-1)).toMatchObject({ childId: SECOND_ID });
        expect(
          screen.getByRole("button", { name: "移動をやり直す" }),
        ).toBeDisabled();
      });

      it("根と子を一緒に選んで子を掴んでも、動かすのは子だけ（離しても根の移動を取り消さない）", async () => {
        const { socket } = mapWithBranches();
        const root = within(
          screen.getByTestId(`board-note-${NOTE_ID}`),
        ).getByRole("button", { name: "付箋" });
        fireEvent.pointerDown(root, { pointerId: 1, button: 0, buttons: 1 });
        fireEvent.pointerUp(root, { pointerId: 1 });
        const child = within(
          screen.getByTestId(`board-note-${SECOND_ID}`),
        ).getByRole("button", { name: "付箋" });
        fireEvent.pointerDown(child, {
          pointerId: 2,
          button: 0,
          buttons: 1,
          shiftKey: true,
        });
        fireEvent.pointerUp(child, { pointerId: 2, shiftKey: true });
        const hand = grab(SECOND_ID);
        await hand.move(400, 900);
        hand.drop(400, 900);
        const start = socket.sent
          .map((raw) => JSON.parse(raw))
          .find((message) => message.type === "note:move:start");
        expect(
          start?.targets.map((target: { noteId: string }) => target.noteId),
        ).toEqual([SECOND_ID]);
      });

      it("何もない所へ離すと、何も送らず元の並びの場所へ戻る", async () => {
        const { socket } = mapWithBranches();
        const before = at(SECOND_ID);
        const hand = grab(SECOND_ID);
        await hand.move(400, 900);
        hand.drop(400, 900);
        expect(connects(socket)).toEqual([]);
        expect(at(SECOND_ID)).toEqual(before);
      });

      it("付箋の＋を掴んで別の付箋まで引いて離すと、その付箋を子としてつなぐ", async () => {
        const { socket } = mapWithBranches();
        const surface = within(
          screen.getByTestId(`board-note-${NOTE_ID}`),
        ).getByRole("button", { name: "付箋" });
        fireEvent.pointerDown(surface, { pointerId: 1, button: 0, buttons: 1 });
        fireEvent.pointerUp(surface, { pointerId: 1 });
        const handle = within(
          screen.getByTestId(`board-note-${NOTE_ID}`),
        ).getByRole("button", { name: "枝を伸ばす", hidden: true });
        const target = at(GRANDCHILD_ID);
        const { x: worldX, y: worldY } = { x: target.x + 20, y: target.y + 20 };
        // 盤面のカメラ（画面の座標 = 盤面の座標 × 拡大率 + ずれ）を読み、指す画面の座標を出す。
        const [, panX, panY, zoom] = (
          screen
            .getByTestId("board-canvas")
            .style.transform.match(
              /translate3d\((-?[\d.]+)px, (-?[\d.]+)px, [^)]*\) scale\((-?[\d.]+)\)/,
            ) ?? []
        ).map(Number);
        const client = {
          clientX: worldX * zoom + panX,
          clientY: worldY * zoom + panY,
        };
        fireEvent.pointerDown(handle, {
          pointerId: 9,
          button: 0,
          buttons: 1,
          clientX: 0,
          clientY: 0,
        });
        fireEvent.pointerMove(window, { pointerId: 9, buttons: 1, ...client });
        expect(screen.getByTestId("mind-map-drop-target")).toHaveStyle({
          left: `${target.x}px`,
        });
        fireEvent.pointerUp(window, { pointerId: 9, ...client });
        fireEvent.click(handle);
        expect(connects(socket)).toEqual([
          { type: "branch:connect", parentId: NOTE_ID, childId: GRANDCHILD_ID },
        ]);
        expect(
          screen.queryByRole("textbox", { name: "枝の先に書く" }),
        ).toBeNull();
      });

      it("列から出して別の付箋に寄せて離すと、その付箋へつなぎ直す", async () => {
        const { socket } = mapWithBranches();
        const second = at(SECOND_ID);
        const grandchild = at(GRANDCHILD_ID);
        const hand = grab(SECOND_ID);
        const dx = grandchild.x - second.x;
        const dy = grandchild.y - second.y;
        await hand.move(dx, dy);
        expect(screen.getByTestId("mind-map-drop-target")).toHaveStyle({
          left: `${grandchild.x}px`,
        });
        hand.drop(dx, dy);
        expect(connects(socket)).toEqual([
          {
            type: "branch:connect",
            parentId: GRANDCHILD_ID,
            childId: SECOND_ID,
            beforeChildId: null,
          },
        ]);
      });
    });

    it("自由に置く部屋では、枝でつないでも付箋は置いた所のまま", () => {
      const { socket } = connectWithSnapshot(
        [
          protocolNote({ x: 400, y: 300 }),
          protocolNote({ id: TARGET_NOTE_ID, x: 2000, y: 2000 }),
        ],
        {
          phase: { kind: "free" },
          timer: { status: "idle" },
          boardMode: "free",
        },
      );
      act(() =>
        socket.simulateServerMessage({
          type: "branch:added",
          branch: { parentId: NOTE_ID, childId: TARGET_NOTE_ID },
        }),
      );
      expect(
        screen.getByTestId(`board-note-${TARGET_NOTE_ID}`).style.left,
      ).toBe("2000px");
    });

    it("マインドマップで作っていない部屋では、真ん中の付箋を置かない", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
        roomName: "新しい機能",
      });
      expect(creates(socket)).toEqual([]);
    });
  });

  it("タイマーが止まったままでも、ほかの人の付箋を掴んで動かせる", () => {
    const { socket } = connectWithSnapshot(
      [protocolNote({ authorId: OTHER_USER_ID, x: 400, y: 300 })],
      {
        phase: { kind: "free" },
        timer: { status: "idle" },
        moveProtocolVersion: 1,
      },
    );
    const surface = within(screen.getAllByTestId("note-card")[0]).getByRole(
      "button",
      { name: "付箋" },
    );
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      buttons: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      buttons: 1,
      clientX: 130,
      clientY: 130,
    });
    fireEvent.pointerUp(viewport, { pointerId: 1, clientX: 250, clientY: 200 });
    expectSent(socket, {
      type: "note:move:start",
      targets: [expect.objectContaining({ noteId: NOTE_ID })],
    });
    expectSent(socket, {
      type: "note:move:commit",
      delta: expect.not.objectContaining({ x: 0, y: 0 }),
    });
  });

  describe("書いた付箋を手元に置く", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    // 書いて作れた付箋を、サーバーが板に置いた場所つきで返す。
    function post(
      socket: FakeWebSocket,
      id: string,
      content: string,
      at: { x: number; y: number } = { x: 400, y: 300 },
    ) {
      submitPrivateNote(content);
      const create = socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:create")
        .at(-1);
      const note = protocolNote({ id, content, ...at });
      act(() =>
        socket.simulateServerMessage({
          type: "note:inserted",
          operationId: create.operationId,
          note,
        }),
      );
      return note;
    }
    const boardNote = (id: string) =>
      document.querySelector<HTMLElement>(`[data-testid="board-note-${id}"]`);
    // 板の付箋が見えているか。手元にある間は板では見せない。
    const isHiddenOnBoard = (id: string) => {
      const note = boardNote(id);
      if (!note) throw new Error(`板に付箋 ${id} がありません。`);
      return getComputedStyle(note).visibility === "hidden";
    };

    it("書いた付箋は書く欄の上に出て板では見えず、触らなければ約 3 秒で板に入る", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      post(socket, NOTE_ID, "駅前で朝市");
      const held = screen.getByTestId("free-board-held-note");
      expect(held).toHaveTextContent("駅前で朝市");
      expect(boardNote(NOTE_ID)).not.toBeNull();
      expect(isHiddenOnBoard(NOTE_ID)).toBe(true);

      act(() => vi.advanceTimersByTime(2900));
      expect(screen.getByTestId("free-board-held-note")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(200));
      expect(screen.queryByTestId("free-board-held-note")).toBeNull();
      expect(isHiddenOnBoard(NOTE_ID)).toBe(false);
      // アプリが置いた場所のまま。移動は送らない。
      expect(
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "note:move"),
      ).toEqual([]);
    });

    it("掴んでいる間は時間を止め、板の上で離すとその場所へ動かす", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      const note = post(socket, NOTE_ID, "駅前で朝市");
      const viewport = screen.getByTestId("board-scroller");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
      const held = screen.getByTestId("free-board-held-note");
      held.getBoundingClientRect = () => new DOMRect(400, 600, 144, 108);
      fireEvent.pointerDown(held, {
        pointerId: 5,
        button: 0,
        clientX: 400,
        clientY: 600,
      });
      act(() => vi.advanceTimersByTime(10_000));
      expect(screen.getByTestId("free-board-held-note")).toHaveAttribute(
        "data-paused",
      );
      fireEvent.pointerMove(held, { pointerId: 5, clientX: 300, clientY: 300 });
      fireEvent.pointerUp(held, { pointerId: 5, clientX: 200, clientY: 150 });
      const moves = socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:move");
      expect(moves).toHaveLength(1);
      expect(moves[0]).toMatchObject({ noteId: NOTE_ID });
      expect(screen.queryByTestId("free-board-held-note")).toBeNull();
      act(() =>
        socket.simulateServerMessage({
          type: "note:updated",
          note: { ...note, x: moves[0].x, y: moves[0].y, positionRevision: 1 },
        }),
      );
      expect(isHiddenOnBoard(NOTE_ID)).toBe(false);
    });

    it("人が離した付箋は、届くのを待たずに離した場所へそのまま出し、アプリの場所から滑らせない", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      const note = post(socket, NOTE_ID, "駅前で朝市", { x: 40, y: 900 });
      const viewport = screen.getByTestId("board-scroller");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
      const held = screen.getByTestId("free-board-held-note");
      held.getBoundingClientRect = () => new DOMRect(400, 600, 144, 108);
      fireEvent.pointerDown(held, {
        pointerId: 5,
        button: 0,
        clientX: 400,
        clientY: 600,
      });
      fireEvent.pointerMove(held, { pointerId: 5, clientX: 600, clientY: 200 });
      fireEvent.pointerUp(held, { pointerId: 5, clientX: 600, clientY: 200 });
      const move = socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:move")
        .at(-1);
      const onBoard = boardNote(NOTE_ID);
      if (!onBoard) throw new Error("板に付箋がありません。");
      // 離したその時から、離した場所に見えている（手元が消えて板にも無い間を作らない）。
      expect(isHiddenOnBoard(NOTE_ID)).toBe(false);
      expect(onBoard.style.left).toBe(`${move.x}px`);
      expect(onBoard.style.top).toBe(`${move.y}px`);
      // アプリの場所から離した場所へ動かす動きを付けない。
      expect(onBoard.className).not.toMatch(/transition-\[left,top\]/);
      act(() =>
        socket.simulateServerMessage({
          type: "note:updated",
          note: { ...note, x: move.x, y: move.y, positionRevision: 1 },
        }),
      );
      // 届いても、同じ要素のまま同じ場所に残る（作り直して入場の動きを出さない）。
      expect(boardNote(NOTE_ID)).toBe(onBoard);
      expect(onBoard.style.left).toBe(`${move.x}px`);
      expect(onBoard.style.top).toBe(`${move.y}px`);
      expect(isHiddenOnBoard(NOTE_ID)).toBe(false);
    });

    it("盤面の外や触っただけで離したら手元に戻し、残りの時間から数える", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      post(socket, NOTE_ID, "駅前で朝市");
      const viewport = screen.getByTestId("board-scroller");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
      act(() => vi.advanceTimersByTime(1000));
      const held = screen.getByTestId("free-board-held-note");
      fireEvent.pointerDown(held, {
        pointerId: 5,
        button: 0,
        clientX: 400,
        clientY: 600,
      });
      act(() => vi.advanceTimersByTime(5000));
      fireEvent.pointerUp(held, { pointerId: 5, clientX: 1200, clientY: 900 });
      expect(screen.getByTestId("free-board-held-note")).not.toHaveAttribute(
        "data-paused",
      );
      act(() => vi.advanceTimersByTime(1900));
      expect(screen.getByTestId("free-board-held-note")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(200));
      expect(screen.queryByTestId("free-board-held-note")).toBeNull();
      expect(
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "note:move"),
      ).toEqual([]);
    });

    it("書く欄や道具の上で離したら、板に置かず手元に戻す", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      post(socket, NOTE_ID, "駅前で朝市");
      const viewport = screen.getByTestId("board-scroller");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
      const held = screen.getByTestId("free-board-held-note");
      const composer = screen.getByRole("textbox", { name: "付箋を書く" });
      // 離した所には、掴んでいる手元の付箋とその下の書く欄がある。
      // jsdom には当たり判定が無いので、離した所にある要素を与える。
      Object.defineProperty(document, "elementsFromPoint", {
        configurable: true,
        value: () => [held, composer],
      });
      fireEvent.pointerDown(held, {
        pointerId: 5,
        button: 0,
        clientX: 400,
        clientY: 700,
      });
      fireEvent.pointerUp(held, { pointerId: 5, clientX: 420, clientY: 760 });
      Reflect.deleteProperty(document, "elementsFromPoint");
      expect(
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "note:move"),
      ).toEqual([]);
      expect(screen.getByTestId("free-board-held-note")).toBeInTheDocument();
    });

    it("見えない所に置かれる付箋は、手元にある間は視点を動かさず、板へ入るときに見える所へ動かす", () => {
      // 板に付箋がある状態から始め、最初に板を合わせる動きと見分ける。
      const { socket } = connectWithSnapshot(
        [protocolNote({ id: TARGET_NOTE_ID, x: 400, y: 300 })],
        {
          phase: { kind: "free" },
          timer: { status: "idle" },
        },
      );
      const viewport = screen.getByTestId("board-scroller");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
      const canvas = screen.getByTestId("board-canvas");
      // 視点の左上が、遠くの付箋（x 6000）の近くまで動いたか。
      const followsFarNote = () =>
        Number.parseFloat(
          /translate3d\((-?[\d.]+)px/.exec(canvas.style.transform)?.[1] ?? "0",
        ) < -3000;
      post(socket, NOTE_ID, "駅前で朝市", { x: 6000, y: 4000 });
      act(() => vi.advanceTimersByTime(1000));
      expect(followsFarNote()).toBe(false);
      act(() => vi.advanceTimersByTime(2500));
      expect(screen.queryByTestId("free-board-held-note")).toBeNull();
      // 視点は少しかけて動く。
      act(() => vi.advanceTimersByTime(1000));
      expect(followsFarNote()).toBe(true);
    });

    it("続けて書いたら、前の付箋は待たずに板へ入れ、手元には新しい 1 枚だけを置く", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      post(socket, NOTE_ID, "ひとつめ");
      post(socket, TARGET_NOTE_ID, "ふたつめ");
      const held = screen.getAllByTestId("free-board-held-note");
      expect(held).toHaveLength(1);
      expect(held[0]).toHaveTextContent("ふたつめ");
      expect(isHiddenOnBoard(NOTE_ID)).toBe(false);
      expect(isHiddenOnBoard(TARGET_NOTE_ID)).toBe(true);
    });

    it("手元にある間にペンへ持ち替えたら、待たずに板へ入れる", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      post(socket, NOTE_ID, "駅前で朝市");
      expect(isHiddenOnBoard(NOTE_ID)).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "ペン" }));
      expect(screen.queryByTestId("free-board-held-note")).toBeNull();
      expect(isHiddenOnBoard(NOTE_ID)).toBe(false);
    });

    it("前に「置き場所を選ぶ」を切った部屋でも、書いた付箋はいったん手元に置く", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
        boardFeatures: { pen: true, hold: false },
      });
      post(socket, NOTE_ID, "駅前で朝市");
      expect(screen.getByTestId("free-board-held-note")).toBeInTheDocument();
      expect(isHiddenOnBoard(NOTE_ID)).toBe(true);
    });
  });

  it("フリーボードで付箋を選ぶと横に操作が出て、複製を送れる。2 枚選ぶと横や縦に並べ直して送る", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
    ];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    const surfaceOf = (index: number) =>
      within(screen.getAllByTestId("note-card")[index]).getByRole("button", {
        name: "付箋",
      });
    const press = (index: number, shiftKey = false) => {
      const surface = surfaceOf(index);
      const point = { pointerId: 1, clientX: 10, clientY: 10, shiftKey };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    };
    expect(screen.queryByRole("toolbar", { name: "選んだ付箋" })).toBeNull();
    press(0);
    const actions = screen.getByRole("toolbar", { name: "選んだ付箋" });
    expect(
      within(actions).queryByRole("button", { name: "横に並べる" }),
    ).toBeNull();
    fireEvent.click(within(actions).getByRole("button", { name: "複製" }));
    expect(
      sent().filter((message) => message.type === "note:duplicate"),
    ).toEqual([expect.objectContaining({ noteId: NOTE_ID })]);

    press(1, true);
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "選んだ付箋" })).getByRole(
        "button",
        { name: "横に並べる" },
      ),
    );
    expect(sent().filter((message) => message.type === "note:move")).toEqual([
      { type: "note:move", noteId: other, x: 300, y: 500 },
      { type: "note:move", noteId: NOTE_ID, x: 300 + 224, y: 500 },
    ]);
  });

  it("フリーボードで自分の付箋は、選んで Delete・Backspace・消すボタンで消せる（2 枚以上もまとめて）。ほかの人の付箋を含むと消すボタンは出ない", () => {
    const second = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const others = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: second, content: "ふたつめ", x: 300, y: 620 }),
      protocolNote({
        id: others,
        authorId: OTHER_USER_ID,
        content: "ほかの人",
        x: 900,
        y: 300,
      }),
    ];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const deleted = () =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:delete")
        .map((message) => message.noteId);
    const surfaceOf = (id: string) =>
      within(
        screen
          .getAllByTestId("note-card")
          .find((card) => card.dataset.noteId === id) as HTMLElement,
      ).getByRole("button", { name: "付箋" });
    const press = (id: string, shiftKey = false) => {
      const surface = surfaceOf(id);
      const point = { pointerId: 1, clientX: 10, clientY: 10, shiftKey };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    };

    press(NOTE_ID);
    fireEvent.keyDown(surfaceOf(NOTE_ID), { key: "Delete" });
    expect(deleted()).toEqual([NOTE_ID]);

    press(second);
    fireEvent.keyDown(surfaceOf(second), { key: "Backspace" });
    expect(deleted()).toEqual([NOTE_ID, second]);

    press(others);
    fireEvent.keyDown(surfaceOf(others), { key: "Delete" });
    expect(deleted()).toEqual([NOTE_ID, second]);
    expect(
      within(screen.getByRole("toolbar", { name: "選んだ付箋" })).queryByRole(
        "button",
        { name: "付箋を消す" },
      ),
    ).toBeNull();

    press(NOTE_ID);
    press(second, true);
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "選んだ付箋" })).getByRole(
        "button",
        { name: "付箋を消す" },
      ),
    );
    expect(deleted()).toEqual([NOTE_ID, second, NOTE_ID, second]);

    // 2 枚選んだときも、キーで選んだ付箋をまとめて消せる。
    press(NOTE_ID);
    press(second, true);
    fireEvent.keyDown(surfaceOf(second), { key: "Delete" });
    expect(deleted()).toEqual([
      NOTE_ID,
      second,
      NOTE_ID,
      second,
      NOTE_ID,
      second,
    ]);

    // 範囲ドラッグで選ぶと盤面にフォーカスが残るので、盤面で押しても消せる。
    press(NOTE_ID);
    press(second, true);
    fireEvent.keyDown(screen.getByTestId("board-scroller"), { key: "Delete" });
    expect(deleted()).toHaveLength(8);
    press(others);
    fireEvent.keyDown(screen.getByTestId("board-scroller"), { key: "Delete" });
    expect(deleted()).toHaveLength(8);

    // ほかの人の付箋が混ざった 2 枚は、付箋の上で押しても消さない。
    press(NOTE_ID);
    press(others, true);
    fireEvent.keyDown(surfaceOf(NOTE_ID), { key: "Delete" });
    expect(deleted()).toHaveLength(8);

    // つながっていない間は、盤面で押しても消さない（切れた時点で選択も解ける）。
    press(NOTE_ID);
    press(second, true);
    act(() => socket.simulateUnexpectedClose());
    fireEvent.keyDown(screen.getByTestId("board-scroller"), { key: "Delete" });
    expect(deleted()).toHaveLength(8);
  });

  it("フリーボードで自分が消した付箋は、消した直後の「元に戻す」と Ctrl/⌘+Z で戻せる", () => {
    const second = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const { socket } = connectWithSnapshot(
      [
        protocolNote({ x: 700, y: 500 }),
        protocolNote({ id: second, content: "ふたつめ", x: 300, y: 620 }),
      ],
      { phase: { kind: "free" }, timer: { status: "idle" } },
    );
    const undeleted = () =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:undelete")
        .map((message) => message.noteId);
    const surfaceOf = (id: string) =>
      within(
        screen
          .getAllByTestId("note-card")
          .find((card) => card.dataset.noteId === id) as HTMLElement,
      ).getByRole("button", { name: "付箋" });
    const removeNote = (id: string) => {
      const surface = surfaceOf(id);
      const point = { pointerId: 1, clientX: 10, clientY: 10 };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
      fireEvent.keyDown(surface, { key: "Delete" });
      act(() =>
        socket.simulateServerMessage({ type: "note:deleted", noteId: id }),
      );
    };
    notifyMocks.notesDeleted.mockClear();

    removeNote(NOTE_ID);
    expect(notifyMocks.notesDeleted).toHaveBeenCalledTimes(1);
    const [count, onUndo] = notifyMocks.notesDeleted.mock.calls[0];
    expect(count).toBe(1);
    captureAnalyticsEvent.mockClear();
    act(() => onUndo());
    expect(undeleted()).toEqual([NOTE_ID]);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("notes_undeleted", {
      via: "notice",
      count: "1",
    });

    removeNote(second);
    notifyMocks.dismissNotesDeleted.mockClear();
    fireEvent.keyDown(screen.getByTestId("board-scroller"), {
      key: "z",
      ctrlKey: true,
    });
    expect(undeleted()).toEqual([NOTE_ID, second]);
    // 戻したら通知を閉じる。残った通知のボタンを押しても、別の消しは戻さない。
    expect(notifyMocks.dismissNotesDeleted).toHaveBeenCalled();
    const [, staleUndo] = notifyMocks.notesDeleted.mock.calls[1];
    act(() => staleUndo());
    expect(undeleted()).toEqual([NOTE_ID, second]);
    expect(captureAnalyticsEvent).toHaveBeenLastCalledWith("notes_undeleted", {
      via: "history",
      count: "1",
    });
    // 戻すものが無くなったら、もう送らない。
    fireEvent.keyDown(screen.getByTestId("board-scroller"), {
      key: "z",
      metaKey: true,
    });
    expect(undeleted()).toEqual([NOTE_ID, second]);
  });

  it("フリーボードで 2 枚選んでグループにすると、名前を付けて重心のあたりへ寄せるよう頼む", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
    ];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    const press = (index: number, shiftKey = false) => {
      const surface = within(
        screen.getAllByTestId("note-card")[index] as HTMLElement,
      ).getByRole("button", { name: "付箋" });
      const point = { pointerId: 1, clientX: 10, clientY: 10, shiftKey };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    };
    press(0);
    // 1 枚ではグループにしない。
    expect(
      within(screen.getByRole("toolbar", { name: "選んだ付箋" })).queryByRole(
        "button",
        { name: "グループにする" },
      ),
    ).toBeNull();
    press(1, true);
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "選んだ付箋" })).getByRole(
        "button",
        { name: "グループにする" },
      ),
    );
    // 付箋を寄せる位置は RoomDO が決め、移動として記録する（元に戻すで戻る）。
    expect(
      sent().filter((message) => message.type.startsWith("group:")),
    ).toEqual([
      {
        type: "group:arrange",
        operationId: expect.any(String),
        mode: "group",
        noteIds: expect.arrayContaining([NOTE_ID, other]),
        name: "グループ A",
      },
    ]);
  });

  it("フリーボードでグループの付箋を選ぶと、付箋を動かさずにグループを解ける", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const groupId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 900, y: 500 }),
    ];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
      groups: [
        {
          id: groupId,
          name: "グループ A",
          noteIds: [NOTE_ID, other],
          createdAt: "2026-12-11T00:00:00.000Z",
          updatedAt: "2026-12-11T00:00:00.000Z",
        } as PersistentGroup,
      ],
    });
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    expect(
      screen.getByRole("button", { name: "グループ A" }),
    ).toBeInTheDocument();
    const surface = within(
      screen.getAllByTestId("note-card")[0] as HTMLElement,
    ).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.click(
      within(screen.getByRole("toolbar", { name: "選んだ付箋" })).getByRole(
        "button",
        { name: "グループを解く" },
      ),
    );
    expect(sent().filter((message) => message.type === "group:delete")).toEqual(
      [{ type: "group:delete", groupId }],
    );
    expect(screen.queryByRole("button", { name: "グループ A" })).toBeNull();
  });

  it("フリーボードで選んだ付箋は Ctrl / Cmd + G でグループにでき（寄せるよう頼む）、Shift も押すと解ける", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const groupId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
    ];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    const surfaces = screen
      .getAllByTestId("note-card")
      .map((card) => within(card).getByRole("button", { name: "付箋" }));
    for (const [index, surface] of surfaces.entries()) {
      const point = {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        shiftKey: index > 0,
      };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    }
    fireEvent.keyDown(surfaces[1] as HTMLElement, { key: "g", ctrlKey: true });
    expect(
      sent().filter((message) => message.type === "group:arrange"),
    ).toEqual([
      expect.objectContaining({
        mode: "group",
        noteIds: expect.arrayContaining([NOTE_ID, other]),
        name: "グループ A",
      }),
    ]);
    // RoomDO がグループを作ったら、Shift も押すと解ける。
    act(() =>
      socket.simulateServerMessage({
        type: "group:updated",
        group: {
          id: groupId,
          name: "グループ A",
          noteIds: [NOTE_ID, other],
          createdAt: "2026-12-11T00:00:00.000Z",
          updatedAt: "2026-12-11T00:00:00.000Z",
        },
        groupRevision: 1,
      }),
    );
    fireEvent.keyDown(surfaces[1] as HTMLElement, {
      key: "G",
      metaKey: true,
      shiftKey: true,
    });
    expect(sent().filter((message) => message.type === "group:delete")).toEqual(
      [{ type: "group:delete", groupId }],
    );
  });

  it("フリーボードで寄せたまとまりが画面の外に出たら、押した人の視点だけを倍率を変えずにそこへ動かす", async () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const notes = [
      protocolNote({ x: 200, y: 200 }),
      protocolNote({ id: other, content: "ふたつめ", x: 500, y: 300 }),
    ];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const canvas = screen.getByTestId("board-canvas");
    const scroller = canvas.parentElement;
    if (!scroller) throw new Error("ボードスクローラーがありません");
    Object.defineProperty(scroller, "getBoundingClientRect", {
      value: () => new DOMRect(0, 0, 1289, 900),
    });
    // 視点を滑らかに動かす途中を待たず、着いた所を見る（「視差効果を減らす」と同じ動き）。
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    onTestFinished(() => {
      window.matchMedia = original;
    });
    const surfaces = screen
      .getAllByTestId("note-card")
      .map((card) => within(card).getByRole("button", { name: "付箋" }));
    for (const [index, surface] of surfaces.entries()) {
      const point = {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        shiftKey: index > 0,
      };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    }
    fireEvent.keyDown(surfaces[1] as HTMLElement, { key: "g", ctrlKey: true });
    const request = socket.sent
      .map((raw) => JSON.parse(raw))
      .find((message) => message.type === "group:arrange");
    const scaleOf = () =>
      Number(canvas.style.transform.match(/scale\(([^)]+)\)/)?.[1] ?? 1);
    const cameraBefore = canvas.style.transform;
    const scaleBefore = scaleOf();
    act(() => {
      socket.simulateServerMessage({
        type: "notes:moved",
        operationId: request.operationId,
        groups: [],
        groupRevision: 1,
        notes: notes.map((note, index) => ({
          ...note,
          x: 6000 + index * 220,
          y: 6000,
        })),
      });
      socket.simulateServerMessage({
        type: "note:move:result",
        operationId: request.operationId,
        status: "accepted",
      });
    });
    await waitFor(() => expect(canvas.style.transform).not.toBe(cameraBefore));
    expect(scaleOf()).toBe(scaleBefore);
  });

  it("フリーボードの投票中は、グループにする・解く・名前を変える操作に入らない", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
    ];
    const now = new Date().toISOString();
    connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
      groups: [
        {
          id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          name: "まとめ",
          noteIds: [NOTE_ID, other],
          createdAt: now,
          updatedAt: now,
        } as PersistentGroup,
      ],
    });
    expect(screen.getByRole("button", { name: "まとめ" })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
    expect(screen.queryByRole("button", { name: "まとめ" })).toBeNull();
    expect(screen.getByTestId("group-name-display")).toHaveTextContent(
      "まとめ",
    );
    const surface = within(
      screen.getAllByTestId("note-card")[0] as HTMLElement,
    ).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(screen.queryByRole("button", { name: "グループを解く" })).toBeNull();
  });

  it("フリーボードのグループ分けは「タイマー・投票・決定」の欄で切り替え、切っている間は枠・名前・グループにする操作・AI の入口を出さない", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const third = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
      protocolNote({ id: third, content: "みっつめ", x: 900, y: 620 }),
    ];
    const now = new Date().toISOString();
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
      aiFeatures: true,
      boardFeatures: { pen: true, grouping: false },
      groups: [
        {
          id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          name: "まとめ",
          noteIds: [NOTE_ID, other],
          createdAt: now,
          updatedAt: now,
        } as PersistentGroup,
      ],
    });
    const sent = () => socket.sent.map((raw) => JSON.parse(raw));
    expect(screen.queryByTestId("note-group-card")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "AI でグループ分け" }),
    ).toBeNull();
    const surfaces = screen
      .getAllByTestId("note-card")
      .map((card) => within(card).getByRole("button", { name: "付箋" }));
    for (const [index, surface] of surfaces.slice(0, 2).entries()) {
      const point = {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        shiftKey: index > 0,
      };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    }
    expect(screen.queryByRole("button", { name: "グループにする" })).toBeNull();
    expect(screen.queryByRole("button", { name: "グループを解く" })).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "グループ分けを始める" }),
    );
    expect(
      sent().filter((message) => message.type === "room:board-features"),
    ).toEqual([
      expect.objectContaining({
        features: expect.objectContaining({ grouping: true }),
      }),
    ]);
    // 返事を待たずに、残しておいたグループが同じ形で出る。
    expect(screen.getByTestId("group-name-display")).toHaveTextContent(
      "まとめ",
    );
  });

  it("フリーボードで「このグループで確定する」と、枠と名前は見えたまま、グループにする・解く・名前を変える・AI の入口を出さず、「変更を再開する」で戻る", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const notes = [
      protocolNote({ x: 700, y: 500 }),
      protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
    ];
    const now = new Date().toISOString();
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
      aiFeatures: true,
      boardFeatures: { pen: true },
      groups: [
        {
          id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          name: "まとめ",
          noteIds: [NOTE_ID, other],
          createdAt: now,
          updatedAt: now,
        } as PersistentGroup,
      ],
    });
    const sent = () =>
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "room:board-features");
    expect(screen.getByRole("button", { name: "まとめ" })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "このグループで確定する" }),
    );
    expect(sent()).toEqual([
      expect.objectContaining({
        features: expect.objectContaining({ groupingEditable: false }),
      }),
    ]);
    // 返事を待たずに確定し、名札は見えるが押して直せない。
    expect(screen.queryByRole("button", { name: "まとめ" })).toBeNull();
    expect(screen.getByTestId("group-name-display")).toHaveTextContent(
      "まとめ",
    );
    expect(screen.getByTestId("note-group-card")).toHaveAttribute(
      "data-locked",
      "true",
    );
    expect(
      screen.queryByRole("button", { name: "AI でグループ分け" }),
    ).toBeNull();
    const surface = within(
      screen.getAllByTestId("note-card")[0] as HTMLElement,
    ).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(screen.queryByRole("button", { name: "グループを解く" })).toBeNull();
    fireEvent.keyDown(surface, { key: "G", ctrlKey: true, shiftKey: true });
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "group:delete"),
    ).toEqual([]);

    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "変更を再開する" }));
    expect(sent().at(-1)).toEqual(
      expect.objectContaining({
        features: expect.objectContaining({ groupingEditable: true }),
      }),
    );
    expect(screen.getByRole("button", { name: "まとめ" })).toBeInTheDocument();
  });

  describe("スマホ縦", () => {
    const original = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes("width < 640px"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = original;
    });

    it("PRD の札に角のつまみを出さない（札は全画面で開いて読み、盤面は指で動かす）", () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(null, { status: 404 })),
      );
      connectWithSnapshot([], {
        phase: { kind: "free" },
        boardMode: "free",
        continuation: buildRoomContinuation(),
        prdCard: { x: 40, y: 80 },
        prdCardWidth: 720,
      });
      const card = screen.getByRole("region", { name: "企画書" });
      // 幅は PC と同じに出す。
      expect(card).toHaveInlineStyle({ transform: "scale(2)" });
      expect(card.querySelector("[data-prd-card-corner]")).toBeNull();
      vi.unstubAllGlobals();
    });

    it("ペンを選んで描け、もう一度押すとやめる。「…」に使う道具の切り替えは無い", () => {
      const { socket } = connectWithSnapshot([], {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      const pen = screen.getByRole("button", { name: "ペン" });
      fireEvent.click(pen);
      expect(pen).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("toolbar", { name: "ペンの道具" })).toBeVisible();
      const surface = screen.getByTestId("pen-surface");
      surface.getBoundingClientRect = () => new DOMRect(0, 0, 390, 700);
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        button: 0,
        pointerType: "touch",
        clientX: 100,
        clientY: 100,
      });
      fireEvent.pointerMove(surface, {
        pointerId: 1,
        pointerType: "touch",
        clientX: 160,
        clientY: 150,
      });
      fireEvent.pointerUp(surface, {
        pointerId: 1,
        pointerType: "touch",
        clientX: 160,
        clientY: 150,
      });
      expect(
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "stroke:add"),
      ).toHaveLength(1);
      fireEvent.click(pen);
      expect(pen).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(screen.getByRole("button", { name: "ほかの道具" }));
      expect(screen.queryByRole("checkbox", { name: "ペン" })).toBeNull();
    });

    it("付箋をタップすると選んだ付箋の操作が出て、「付箋を足して選ぶ」で 2 枚目も選び、横に並べられる", () => {
      const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
      const notes = [
        protocolNote({ x: 700, y: 500 }),
        protocolNote({ id: other, content: "ふたつめ", x: 300, y: 620 }),
      ];
      const { socket } = connectWithSnapshot(notes, {
        phase: { kind: "free" },
        timer: { status: "idle" },
      });
      const tap = (index: number) => {
        const surface = within(
          screen.getAllByTestId("note-card")[index],
        ).getByRole("button", { name: "付箋" });
        const point = {
          pointerId: 1,
          pointerType: "touch",
          clientX: 10,
          clientY: 10,
        };
        fireEvent.pointerDown(surface, point);
        fireEvent.pointerUp(surface, point);
      };
      tap(0);
      const actions = () => screen.getByRole("toolbar", { name: "選んだ付箋" });
      fireEvent.click(
        within(actions()).getByRole("button", { name: "付箋を足して選ぶ" }),
      );
      tap(1);
      fireEvent.click(
        within(actions()).getByRole("button", { name: "横に並べる" }),
      );
      expect(
        socket.sent
          .map((raw) => JSON.parse(raw))
          .filter((message) => message.type === "note:move"),
      ).toEqual([
        { type: "note:move", noteId: other, x: 300, y: 500 },
        { type: "note:move", noteId: NOTE_ID, x: 300 + 224, y: 500 },
      ]);
    });
  });

  it("選んだ付箋の操作は、ペンを使っている間は出さず、つながっていない間は押せない", () => {
    const notes = [protocolNote({ x: 700, y: 500 })];
    const { socket } = connectWithSnapshot(notes, {
      phase: { kind: "free" },
      timer: { status: "idle" },
    });
    const surface = within(screen.getByTestId("note-card")).getByRole(
      "button",
      { name: "付箋" },
    );
    const point = { pointerId: 1, clientX: 10, clientY: 10 };
    fireEvent.pointerDown(surface, point);
    fireEvent.pointerUp(surface, point);
    const actions = () => screen.queryByRole("toolbar", { name: "選んだ付箋" });
    expect(actions()).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "ペン" }));
    expect(actions()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "選択ツール" }));
    const again = within(screen.getByTestId("note-card")).getByRole("button", {
      name: "付箋",
    });
    fireEvent.pointerDown(again, point);
    fireEvent.pointerUp(again, point);
    expect(actions()).not.toBeNull();

    act(() => socket.simulateUnexpectedClose());
    // つながっていない間は、操作の列を出さないか、出しても押せない。
    const duplicate = screen.queryByRole("button", { name: "複製" });
    if (duplicate) expect(duplicate).toBeDisabled();
    fireEvent.click(duplicate ?? document.body);
    expect(
      socket.sent
        .map((raw) => JSON.parse(raw))
        .filter((message) => message.type === "note:duplicate"),
    ).toEqual([]);
  });

  it("道具の「…」から、板の付箋を読む順に文字でコピーできる", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    connectWithSnapshot(
      [
        protocolNote({ content: "右", x: 700, y: 100 }),
        protocolNote({
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          content: "左",
          x: 100,
          y: 110,
        }),
      ],
      { phase: { kind: "free" }, timer: { status: "idle" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "ほかの道具" }));
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "付箋を文字でコピー" }),
      );
    });
    expect(writeText).toHaveBeenCalledWith("- 左\n- 右");
    expect(screen.getByText("コピーしました")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("前にペンを切った部屋でも、ペンのボタンを出して描ける", () => {
    connectWithSnapshot([], {
      phase: { kind: "free" },
      timer: { status: "idle" },
      boardFeatures: { pen: false },
    });
    fireEvent.click(screen.getByRole("button", { name: "ペン" }));
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-interaction-tool",
      "pen",
    );
  });
});

describe("本流の整理で、人の手でグループにする・解く", () => {
  const ids = [
    "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
    "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
    "aaaaaaaa-aaaa-4aaa-8aaa-000000000003",
  ];
  const sentArrange = (socket: FakeWebSocket) =>
    socket.sent
      .map((raw) => JSON.parse(raw))
      .filter((message) => message.type === "group:arrange");
  function selectNotes(count: number) {
    const surfaces = screen
      .getAllByTestId("note-card")
      .map((card) => within(card).getByRole("button", { name: "付箋" }));
    for (const [index, surface] of surfaces.slice(0, count).entries()) {
      const point = {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        shiftKey: index > 0,
      };
      fireEvent.pointerDown(surface, point);
      fireEvent.pointerUp(surface, point);
    }
  }

  it("離れた付箋を選んで Ctrl + G を押すと、寄せてまとめるよう RoomDO に頼む", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({ id: ids[0], content: "電車が混む", x: 100, y: 100 }),
        protocolNote({ id: ids[1], content: "バスが遅い", x: 900, y: 600 }),
      ],
      { phase: buildPhaseStep(3, 1) },
    );
    selectNotes(2);
    fireEvent.keyDown(screen.getAllByTestId("note-card")[0] as HTMLElement, {
      key: "g",
      ctrlKey: true,
    });
    expect(sentArrange(socket)).toEqual([
      expect.objectContaining({ mode: "group", noteIds: [ids[0], ids[1]] }),
    ]);
  });

  // ステップで進める使い方では、付箋を選んでも操作の帯を出さない（ADR 0058）。
  it.each(
    ([1, 2, 3] as const).flatMap((phase) =>
      Array.from({ length: PHASE_STEP_COUNTS[phase] }, (_, index) => ({
        phase,
        step: index + 1,
      })),
    ),
  )(
    "本流の $phase-$step では、付箋を選んでも操作の帯を出さない",
    ({ phase, step }) => {
      connectWithSnapshot(
        [
          protocolNote({ id: ids[0], content: "電車が混む", x: 100, y: 100 }),
          protocolNote({ id: ids[1], content: "バスが遅い", x: 900, y: 600 }),
        ],
        { phase: buildPhaseStep(step, phase) },
      );
      // 付箋を選べないステップ（書く・共有など）もあるので、選べる付箋だけを選ぶ。
      for (const [index, surface] of screen
        .queryAllByRole("button", { name: "付箋" })
        .entries()) {
        const point = {
          pointerId: 1,
          clientX: 10,
          clientY: 10,
          shiftKey: index > 0,
        };
        fireEvent.pointerDown(surface, point);
        fireEvent.pointerUp(surface, point);
      }
      // 整理のステップでは付箋を選べる（空振りして黙って通らないよう確かめる）。
      if (isGroupingStep(buildPhaseStep(step, phase)))
        expect(
          screen
            .getAllByTestId("note-card")
            .filter((card) => card.dataset.selected === "true"),
        ).toHaveLength(2);
      expect(screen.queryByRole("toolbar", { name: "選んだ付箋" })).toBeNull();
    },
  );

  it("並べ替えたルームで問いのフェーズに置いた整理でも、付箋を選んで操作の帯を出さない", () => {
    connectWithSnapshot(
      [
        protocolNote({ id: ids[0], content: "電車が混む", x: 100, y: 100 }),
        protocolNote({ id: ids[1], content: "バスが遅い", x: 900, y: 600 }),
      ],
      {
        phase: {
          kind: "step",
          phase: 2,
          step: 3,
          stepKind: "group",
          stepId: "xg2",
        },
        flowSteps: [
          { id: "2-1", phase: 2, kind: "write" },
          { id: "2-2", phase: 2, kind: "share" },
          { id: "xg2", phase: 2, kind: "group" },
          { id: "2-3", phase: 2, kind: "vote" },
          { id: "2-4", phase: 2, kind: "decide" },
        ],
      },
    );
    selectNotes(2);
    expect(
      screen
        .getAllByTestId("note-card")
        .filter((card) => card.dataset.selected === "true"),
    ).toHaveLength(2);
    expect(screen.queryByRole("toolbar", { name: "選んだ付箋" })).toBeNull();
  });

  it("グループの付箋を選んで Ctrl + Shift + G を押すと、離して並べるよう RoomDO に頼む", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({ id: ids[0], content: "電車が混む", x: 100, y: 100 }),
        protocolNote({ id: ids[1], content: "バスが遅い", x: 320, y: 100 }),
        protocolNote({ id: ids[2], content: "眠い", x: 1500, y: 100 }),
      ],
      { phase: buildPhaseStep(3, 1) },
    );
    selectNotes(1);
    fireEvent.keyDown(screen.getAllByTestId("note-card")[0] as HTMLElement, {
      key: "G",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(sentArrange(socket)).toEqual([
      expect.objectContaining({ mode: "ungroup", noteIds: [ids[0]] }),
    ]);
  });

  it("同じフェーズで投票の後に置いた整理では、近さでまとめ直さず、保存したグループのまま枠を描く", () => {
    const now = new Date().toISOString();
    connectWithSnapshot(
      [
        protocolNote({ id: ids[0], content: "電車が混む", x: 2000, y: 2000 }),
        protocolNote({ id: ids[1], content: "バスが遅い", x: 100, y: 100 }),
        protocolNote({ id: ids[2], content: "眠い", x: 320, y: 100 }),
      ],
      {
        phase: {
          kind: "step",
          phase: 1,
          step: 4,
          stepKind: "group",
          stepId: "xg1",
        },
        flowSteps: [
          { id: "1-1", phase: 1, kind: "write" },
          { id: "1-2", phase: 1, kind: "share" },
          { id: "1-4", phase: 1, kind: "vote" },
          { id: "xg1", phase: 1, kind: "group" },
          { id: "1-5", phase: 1, kind: "decide" },
        ],
        groups: [
          {
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            name: "まとめ",
            noteIds: [ids[0], ids[1]],
            createdAt: now,
            updatedAt: now,
          } as PersistentGroup,
        ],
      },
    );
    // 離れて置いた所属の付箋は、それぞれの所に同じ名前の枠を描き、近くの無所属の付箋は入れない。
    expect(
      screen
        .getAllByTestId("group-name-display")
        .map((element) => element.textContent),
    ).toEqual(["まとめ", "まとめ"]);
  });

  it("同じフェーズで投票の後に置いた整理では、グループの操作と AI の入口を出さない", () => {
    const { socket } = connectWithSnapshot(
      [
        protocolNote({ id: ids[0], content: "電車が混む", x: 100, y: 100 }),
        protocolNote({ id: ids[1], content: "バスが遅い", x: 900, y: 600 }),
      ],
      {
        phase: {
          kind: "step",
          phase: 1,
          step: 4,
          stepKind: "group",
          stepId: "xg1",
        },
        flowSteps: [
          { id: "1-1", phase: 1, kind: "write" },
          { id: "1-2", phase: 1, kind: "share" },
          { id: "1-4", phase: 1, kind: "vote" },
          { id: "xg1", phase: 1, kind: "group" },
          { id: "1-5", phase: 1, kind: "decide" },
        ],
        aiFeatures: true,
      },
    );
    selectNotes(2);
    fireEvent.keyDown(screen.getAllByTestId("note-card")[0] as HTMLElement, {
      key: "g",
      ctrlKey: true,
    });
    expect(sentArrange(socket)).toEqual([]);
    expect(
      screen.queryByRole("button", { name: "AI でグループ分け" }),
    ).toBeNull();
  });
});

describe("移る前に張った接続の引き継ぎ", () => {
  afterEach(() => {
    discardEarlyRoomSockets();
    vi.useRealTimers();
  });

  // 先に張った接続が最初の状態を受け取り、その後で盤面が mount する。
  async function mountAfterEarlySnapshot(waitBeforeMountMs = 0) {
    FakeWebSocket.instances = [];
    localStorage.setItem(stepGuideSeenStorageKey(USER_ID, "1-1"), "seen");
    const factory = (url: string) =>
      new FakeWebSocket(url) as unknown as WebSocket;
    openRoomSocketEarly(roomWebSocketUrl(ROOM_ID), factory);
    const early = FakeWebSocket.instances[0];
    if (!early) throw new Error("WebSocket が生成されていない");
    early.simulateOpen();
    early.simulateServerMessage({
      type: "snapshot",
      moveProtocolVersion: 1,
      noteCreateProtocolVersion: 1,
      phaseRevision: 0,
      notes: [],
      members: [],
      phase: buildPhaseStep(1),
      sharing: null,
      decision: null,
      outcomePublished: false,
      adoptionFocusNoteId: null,
      carryovers: [],
      completedVoterIds: [],
      timer: {
        status: "running",
        endsAt: Date.now() + 60_000,
        durationMs: 60_000,
      },
      serverNow: Date.now(),
    });
    if (waitBeforeMountMs > 0) vi.setSystemTime(Date.now() + waitBeforeMountMs);

    render(
      <RoomBoard
        roomId={ROOM_ID}
        inviteCode="AB12CD"
        inviteUrl="https://idea-flow.example/invite/AB12CD"
        currentUserId={USER_ID}
        initialMembers={[]}
        initialPhase={buildPhaseStep(1)}
        webSocketFactory={factory}
      />,
    );
    // 引き継いだ接続の知らせは、mount の後の次の順番で届く。
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("引き継いだ接続に先に届いていた状態でも、付箋を書く欄が出る", async () => {
    await mountAfterEarlySnapshot();

    expect(getPrivateNoteComposer()).toBeEnabled();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  // サーバーの時計との差は、知らせが届いた時刻で測る。渡した時刻で測ると、待った分だけ残り時間が長く出る。
  it("状態が届いてから盤面が出るまで待っても、タイマーの残り時間は届いた時刻で合わせる", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T10:00:00+09:00"));

    await mountAfterEarlySnapshot(4_000);

    expect(screen.getByRole("timer")).toHaveTextContent("00:56");
  });
});

describe("1 人で見るデモの盤面", () => {
  const demo: DemoRoom = { theme: "lunch", isFacilitator: true };
  const fills = (socket: FakeWebSocket) =>
    socket.sent.filter((data) => JSON.parse(data).type === "demo:fill").length;
  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it("見本が自動で入り、押すのは「次へ」だけ。招待の QR は出さない", () => {
    vi.useFakeTimers();
    rememberSoloDemoRoom(ROOM_ID);
    const { socket } = connectWithSnapshot([], { demo });
    const bar = within(screen.getByRole("region", { name: "デモ" }));
    expect(bar.getByRole("button", { name: "次へ" })).toBeDisabled();
    expect(bar.queryByRole("button", { name: /QR/ })).toBeNull();
    act(() => vi.advanceTimersByTime(SOLO_FILL_DELAY_MS));
    expect(fills(socket)).toBe(1);
  });

  it("アイデアの投票は、触らなければ 6 秒待ってから見本を入れる。待つ間の「見本を入れる」は目立たせない", () => {
    vi.useFakeTimers();
    rememberSoloDemoRoom(ROOM_ID);
    const { socket } = connectWithSnapshot([], {
      demo,
      phase: { kind: "step", phase: 3, step: 4 },
    });
    const button = screen.getByTestId("demo-action");
    expect(button).toHaveTextContent("見本を入れる");
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("data-variant", "outline");
    act(() => vi.advanceTimersByTime(5_000));
    fireEvent.pointerDown(screen.getByTestId("room-board-view-root"));
    act(() => vi.advanceTimersByTime(7_000));
    expect(fills(socket)).toBe(0);
    act(() => vi.advanceTimersByTime(1_500));
    expect(fills(socket)).toBe(1);
  });

  it.each([
    ["投票", 4],
    ["決定", 5],
  ])(
    "アイデアの%sで、マウスを動かして読んでいる間は見本を入れず、止めて 8 秒で入れる",
    (_name, step) => {
      vi.useFakeTimers();
      rememberSoloDemoRoom(ROOM_ID);
      const { socket } = connectWithSnapshot([], {
        demo,
        phase: { kind: "step", phase: 3, step },
      });
      const board = screen.getByTestId("room-board-view-root");
      for (let moved = 0; moved < 5; moved += 1) {
        act(() => vi.advanceTimersByTime(4_000));
        fireEvent.pointerMove(board, { pointerType: "mouse" });
      }
      act(() => vi.advanceTimersByTime(7_000));
      expect(fills(socket)).toBe(0);
      act(() => vi.advanceTimersByTime(1_200));
      expect(fills(socket)).toBe(1);
    },
  );

  it("展示のデモは、今までどおり自分で見本を入れ、QR も出す", () => {
    vi.useFakeTimers();
    const { socket } = connectWithSnapshot([], { demo });
    act(() => vi.advanceTimersByTime(10_000));
    expect(fills(socket)).toBe(0);
    const bar = within(screen.getByRole("region", { name: "デモ" }));
    expect(bar.getByRole("button", { name: "見本を入れる" })).toBeEnabled();
    expect(bar.getByRole("button", { name: /QR/ })).toBeVisible();
  });

  it("スマホ縦の共有では、2 列の付箋を読める大きさで幅いっぱいに出す", async () => {
    mockPhoneWidth();
    // 最初に収めるのは描いた直後なので、盤面の大きさは描く前に決めておく。
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(() => new DOMRect(0, 0, 390, 640));
    onTestFinished(() => rect.mockRestore());
    rememberSoloDemoRoom(ROOM_ID);
    const notes = [0, 1, 2, 3, 4, 5, 6, 7].map((index) =>
      protocolNote({
        id: `00000000-0000-4000-8000-00000000010${index}`,
        x: 1000 + (index % 2) * 224,
        y: 1000 + Math.floor(index / 2) * 174,
      }),
    );
    connectWithSnapshot(notes, {
      demo,
      phase: { kind: "step", phase: 1, step: 2 },
    });
    const canvas = screen.getByTestId("board-canvas");
    const camera = () =>
      (canvas.style.transform.match(/-?[\d.]+(?=px|\))/g) ?? []).map(Number);
    await waitFor(() => {
      const [x = 0, , , zoom = 0] = camera();
      const left = 1000 * zoom + x;
      const right = 1424 * zoom + x;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(390);
      expect(right - left).toBeGreaterThan(390 * 0.75);
    });
  });

  it.each([
    ["1 人で見るデモの成果からは、自分のテーマで始められる", true],
    ["展示のデモの成果からは、次のデモを始められる", false],
  ])("%s", (_name, solo) => {
    const continuation = {
      ...buildRoomContinuation(),
      demoTheme: "lunch" as const,
    };
    if (solo) rememberSoloDemoRoom(continuation.originRoomId);
    connectWithSnapshot([], { phase: { kind: "free" }, continuation });
    expect(
      screen.getByRole("link", {
        name: solo ? "自分のテーマで試す" : "次のデモ",
        hidden: true,
      }),
    ).toHaveAttribute("href", solo ? "/home" : "/demo");
  });
});

it("スマホ縦の 2 軸マップの共有は、盤面を自分で動かすと「発表に戻る」を出し、押すと消す（案 B）", () => {
  mockPhoneWidth();
  const { view } = connectWithSnapshot(
    [],
    {
      phase: buildPhaseStep(2, 3),
      members: presenterFollowMembers,
      sharing: buildSharingState({
        status: "active",
        order: [
          { userId: OTHER_USER_ID, name: "参加者", color: "blue" },
          { userId: USER_ID, name: "ホスト", color: "yellow" },
        ],
        currentIndex: 0,
      }),
    },
    () => {
      screen.getByTestId("board-scroller").getBoundingClientRect = () =>
        new DOMRect(0, 0, 390, 844);
    },
  );
  try {
    expect(screen.queryByRole("button", { name: "発表に戻る" })).toBeNull();
    fireEvent.wheel(screen.getByTestId("board-scroller"), {
      deltaX: 40,
      deltaY: 40,
    });
    fireEvent.click(screen.getByRole("button", { name: "発表に戻る" }));
    expect(screen.queryByRole("button", { name: "発表に戻る" })).toBeNull();
  } finally {
    view.unmount();
  }
});
