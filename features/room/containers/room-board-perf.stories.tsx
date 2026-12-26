// 盤面の操作の重さを測るためのストーリー。scripts/perf/board-perf.mts が本番ビルドの
// Storybook で開き、架空の付箋 N 枚を並べた実際の RoomBoard でパン・ズーム・ドラッグを測る。
// ほかの参加者の操作は window.__ibPerf.serverMessage から本人の接続へ流す。
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useMemo } from "react";
import { Toaster } from "@/components/ui/sonner";
import type { RoomPhase } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type { ServerMessage } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import {
  ACTIVE_PREVIEW_MEMBERS,
  createRoomConnectionPreview,
  PREVIEW_SELF,
  PREVIEW_TARGET,
} from "../logic/room-connection-preview.fixture";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { RoomBoard } from "./room-board";

const COLORS = ["yellow", "blue", "pink", "green"] as const;
// 測るステップ（"1-3" のような番号）か "free"（フリーボード）。既定は 1-3（整理）。
function perfPhase(phaseKey: string): RoomPhase {
  if (phaseKey === "free") return { kind: "free" };
  const [phase, step] = phaseKey.split("-").map(Number);
  return buildPhaseStep(step, phase as 1 | 2 | 3);
}

function perfNoteId(index: number): string {
  return `eeeeeeee-eeee-4eee-8eee-${String(index).padStart(12, "0")}`;
}

type Note = ReturnType<typeof buildNote>;

function buildPerfNotes(count: number) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));
  return Array.from({ length: count }, (_, index) =>
    buildNote({
      id: perfNoteId(index),
      authorId: index % 2 === 0 ? PREVIEW_SELF : PREVIEW_TARGET,
      content: `架空の付箋 ${index + 1}：計測のための文`,
      color: COLORS[index % COLORS.length],
      x: 120 + (index % columns) * 220,
      y: 160 + Math.floor(index / columns) * 200,
      stackOrder: index,
    }),
  );
}

type PerfBoardProps = { noteCount: number; phaseKey: string };

function PerfBoard({ noteCount, phaseKey }: PerfBoardProps) {
  const notes = useMemo(() => buildPerfNotes(noteCount), [noteCount]);
  const phase = useMemo(() => perfPhase(phaseKey), [phaseKey]);
  const server = useMemo(
    () =>
      createRoomConnectionPreview("success", {
        phase,
        boardMode: phase.kind === "free" ? "free" : undefined,
        currentUserId: PREVIEW_SELF,
        members: ACTIVE_PREVIEW_MEMBERS,
        notes,
        // 進行中の部屋と同じく、タイマーが動いている間に測る（止まっている間は付箋を動かせない）。
        timer: {
          status: "running",
          endsAt: Date.now() + 600_000,
          durationMs: 600_000,
        },
        moveProtocolVersion: 1,
      }),
    [notes, phase],
  );
  // 本人の接続から送った種類を数え、計測の操作が実際に届いたかを確かめられるようにする。
  const sent = useMemo(() => [] as string[], []);
  const factory = useMemo<typeof server.factory>(
    () =>
      (...args) => {
        const socket = server.factory(...args);
        const send = socket.send.bind(socket);
        socket.send = (data) => {
          if (typeof data === "string")
            sent.push((JSON.parse(data) as { type: string }).type);
          send(data);
        };
        return socket;
      },
    [server, sent],
  );
  useEffect(() => {
    const target = window as unknown as {
      __ibPerf?: {
        serverMessage: (message: ServerMessage) => void;
        noteIds: string[];
        /** 動かし終えて確定した付箋（版が進む）。 */
        movedNote: (id: string, x: number, y: number, revision: number) => Note;
        peerId: string;
        sent: string[];
      };
    };
    target.__ibPerf = {
      serverMessage: server.serverMessage,
      noteIds: notes.map((note) => note.id),
      movedNote: (id, x, y, positionRevision) => {
        const note = notes.find((note) => note.id === id);
        if (!note) throw new Error("計測の付箋がありません。");
        return { ...note, x, y, positionRevision };
      },
      peerId: PREVIEW_TARGET,
      sent,
    };
    return () => {
      delete target.__ibPerf;
    };
  }, [server, notes, sent]);
  return (
    <div style={{ height: "100dvh" }}>
      <RoomBoard
        roomId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        inviteCode="ABC234"
        inviteUrl="https://example.test/invite/ABC234"
        currentUserId={PREVIEW_SELF}
        initialPhase={phase}
        initialMembers={ACTIVE_PREVIEW_MEMBERS}
        webSocketFactory={factory}
        saveDisplayNameAction={server.saveDisplayName}
        signOutAction={async () => {}}
      />
      <Toaster />
    </div>
  );
}

const meta = {
  title: "Room/Perf/Board",
  component: PerfBoard,
  parameters: { layout: "fullscreen", activeRoomConnection: true },
  args: { noteCount: 20, phaseKey: "1-3" },
  decorators: [
    (Story) => {
      for (const phaseKey of ["1-1", "1-2", "1-3", "1-4", "1-5"]) {
        window.localStorage.setItem(
          stepGuideSeenStorageKey(PREVIEW_SELF, phaseKey),
          "seen",
        );
      }
      return <Story />;
    },
  ],
} satisfies Meta<typeof PerfBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Notes20: Story = {};
