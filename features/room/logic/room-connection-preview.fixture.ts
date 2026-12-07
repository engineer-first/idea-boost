// Storybook/実ブラウザのみに使うWS境界。RoomDOの検証はWorker統合テストで行う。
import type { BoardMode } from "@/contracts/board-mode";
import type { RoomPhase } from "@/contracts/phase";
import type {
  ClientMessage,
  Decision,
  ProtocolMember,
  ProtocolNote,
  ServerMessage,
  SharingState,
  TimerState,
} from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import type { RoomSocketFactory } from "@/lib/room-client/room-client";

export const PREVIEW_SELF = "11111111-1111-4111-8111-111111111111";
export const PREVIEW_TARGET = "22222222-2222-4222-8222-222222222222";
export const PREVIEW_MEMBERS: ProtocolMember[] = [
  { userId: PREVIEW_SELF, name: "Yuki Tanaka", color: "yellow" },
  { userId: PREVIEW_TARGET, name: "Hana Sato", color: "blue" },
];
export const OVERFLOW_PREVIEW_MEMBERS: ProtocolMember[] = [
  ...Array.from(
    { length: 12 },
    (_, index): ProtocolMember => ({
      userId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`,
      name: `参加者${index + 1}`,
      color: "blue",
    }),
  ),
  PREVIEW_MEMBERS[0],
];
export const ACTIVE_PREVIEW_MEMBERS: ProtocolMember[] = [
  { userId: PREVIEW_SELF, name: "Yuki Tanaka", color: "yellow" },
  { userId: PREVIEW_TARGET, name: "Hana Sato", color: "blue" },
];
export const ACTIVE_PREVIEW_NOTES: ProtocolNote[] = [
  buildNote({
    id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
    authorId: PREVIEW_SELF,
    content: "初めての参加者が発言しづらい",
    x: 160,
    y: 260,
  }),
  buildNote({
    id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
    authorId: PREVIEW_TARGET,
    content: "考えを付箋に書く時間を設けたい",
    color: "blue",
    x: 440,
    y: 280,
    stackOrder: 1,
  }),
  buildNote({
    id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc3",
    authorId: PREVIEW_SELF,
    content: "全員の案を見ながら次の一歩を決める",
    x: 720,
    y: 340,
    stackOrder: 2,
  }),
];
export const ACTIVE_PREVIEW_TIMER: TimerState = {
  status: "paused",
  remainingMs: 138_000,
  durationMs: 180_000,
};

type PreviewEvent = { data?: string; code?: number; reason?: string };
export type RoomPreviewMode = "success" | "refused" | "reconnect" | "timeout";
export type RoomPreviewServerEvent =
  | "timer-tick"
  | "recipient-left"
  | "disconnect"
  | "reconnect";
export type RoomConnectionPreviewOptions = {
  connectionDelayMs?: number;
  phase?: RoomPhase;
  members?: ProtocolMember[];
  notes?: ProtocolNote[];
  timer?: TimerState;
  sharing?: SharingState | null;
  currentUserId?: string;
  decision?: Decision | null;
  outcomePublished?: boolean;
  // 付箋の移動を今の手順（移動の開始・途中・確定）で扱う接続にする。
  moveProtocolVersion?: 1;
  // 進め方（フリーボードなど）。省くと旧サーバーと同じく送らない。
  boardMode?: BoardMode;
};

class PreviewSocket {
  readyState = 0;
  private listeners = new Map<string, Array<(event: PreviewEvent) => void>>();
  constructor(
    private readonly receive: (
      message: ClientMessage,
      socket: PreviewSocket,
    ) => void,
  ) {}
  addEventListener(type: string, listener: (event: PreviewEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type: string, listener: (event: PreviewEvent) => void) {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((item) => item !== listener),
    );
  }
  emit(type: string, event: PreviewEvent) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
  message(message: ServerMessage) {
    this.emit("message", { data: JSON.stringify(message) });
  }
  send(data: string) {
    this.receive(JSON.parse(data) as ClientMessage, this);
  }
  close() {
    this.readyState = 3;
  }
  disconnect() {
    this.close();
    this.emit("close", { code: 1006, reason: "preview disconnect" });
  }
}

export function createRoomConnectionPreview(
  initialMode: RoomPreviewMode,
  options: RoomConnectionPreviewOptions = {},
) {
  let mode = initialMode;
  let members = options.members ?? PREVIEW_MEMBERS;
  let canReconnect = true;
  let socket: PreviewSocket | undefined;
  const snapshot = (): ServerMessage => ({
    type: "snapshot",
    notes: options.notes ?? [],
    members,
    groups: [],
    phase: options.phase ?? { kind: "lobby" },
    phaseRevision: 0,

    decision: options.decision ?? null,
    outcomePublished: options.outcomePublished ?? false,
    carryovers: [],
    completedVoterIds: [],
    sharing: options.sharing ?? null,
    timer: options.timer ?? { status: "idle" },
    serverNow: Date.now(),
    ...(options.moveProtocolVersion
      ? { moveProtocolVersion: options.moveProtocolVersion }
      : {}),
    ...(options.boardMode ? { boardMode: options.boardMode } : {}),
  });
  function open(created: PreviewSocket): void {
    if (created.readyState !== 0 || !canReconnect) return;
    created.readyState = 1;
    created.emit("open", {});
    created.message(snapshot());
  }
  const factory: RoomSocketFactory = () => {
    const created = new PreviewSocket((message, active) => {
      if (message.type === "member:remove") {
        setTimeout(() => {
          if (active.readyState !== 1) return;
          if (mode === "timeout") {
            mode = "success";
            return;
          }
          if (mode === "refused") {
            mode = "success";
            active.message({
              type: "error",
              code: "forbidden",
              operationId: message.operationId,
              message:
                "操作できませんでした。現在の参加者を確認してから操作し直してください。",
            });
            return;
          }
          members = members.filter(
            (member) => member.userId !== message.targetUserId,
          );
          if (mode === "reconnect") {
            mode = "success";
            active.disconnect();
            return;
          }
          active.message({
            type: "member_left",
            userId: message.targetUserId,
            removedByUserId: options.currentUserId ?? PREVIEW_SELF,
          });
          active.message({
            type: "member:removed",
            targetUserId: message.targetUserId,
            operationId: message.operationId,
          });
        }, 100);
        return;
      }
    });
    socket = created;
    setTimeout(() => open(created), options.connectionDelayMs ?? 0);
    return created as unknown as WebSocket;
  };
  return {
    async saveDisplayName(
      input: import("@/contracts/display-name").SetDisplayNameInput,
    ): Promise<import("@/features/auth").DisplayNameResult> {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (mode === "refused" || mode === "timeout") {
        mode = "success";
        return {
          ok: false,
          error: "表示名を保存できませんでした。もう一度保存してください。",
        };
      }
      const member = members.find((m) => m.userId === input.expectedPrincipal);
      if (!member) return { ok: false, error: "本人を確認できません。" };
      const updated = { ...member, name: input.name };
      members = members.map((m) => (m.userId === updated.userId ? updated : m));
      socket?.message({
        type: "member:renamed",
        member: updated,
        operationId: crypto.randomUUID(),
      });
      return { ok: true, name: input.name };
    },
    factory,
    // 計測用のストーリーが、ほかの参加者の操作（途中位置・カーソル）を本人の接続へ流す。
    serverMessage(message: ServerMessage) {
      socket?.message(message);
    },
    // テストはサーバーからの非同期イベントをこのfixture専用境界へ送る。
    serverEvent(kind: RoomPreviewServerEvent) {
      if (kind === "disconnect") {
        canReconnect = false;
        socket?.disconnect();
      } else if (kind === "reconnect") {
        canReconnect = true;
        if (socket) open(socket);
      } else if (kind === "timer-tick") {
        socket?.message({
          type: "timer:updated",
          timer: options.timer ?? { status: "idle" },
          serverNow: Date.now(),
        });
      } else if (kind === "recipient-left") {
        members = members.filter((member) => member.userId !== PREVIEW_TARGET);
        socket?.message({ type: "member_left", userId: PREVIEW_TARGET });
      }
    },
  };
}
