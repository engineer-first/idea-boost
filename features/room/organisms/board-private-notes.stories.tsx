import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type ComponentProps, type CSSProperties, useRef } from "react";
import { fn } from "storybook/test";
import type { RoomPhase } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { getBoardPermissions } from "../logic/board-permissions";
import { useAdditionalWriting } from "../logic/use-additional-writing";
import { BoardPrivateNotes } from "./board-private-notes";
import canvasStyles from "./room-board-canvas.module.css";

const NOTES = [
  buildNote({ id: "a", content: "迷う所を先に見る", visibility: "private" }),
  buildNote({
    id: "b",
    content: "はじめの 1 分を短くする",
    visibility: "private",
  }),
];

function Playground({
  phase,
  isAdditionalWriting = false,
  ...props
}: {
  phase: RoomPhase;
  isAdditionalWriting?: boolean;
} & Pick<
  ComponentProps<typeof BoardPrivateNotes>,
  "isPhoneBoard" | "canPublishPrivateNote" | "isOwnSharingTurn"
>) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const writing = useAdditionalWriting({
    phase,
    isAdditionalWriting,
    panelRef: toolbarRef,
  });
  return (
    // 書く欄・シートの高さと位置は盤面が CSS 変数で渡すので、ここでも与える。
    <div
      data-testid="board-frame"
      className={`relative h-dvh bg-canvas ${canvasStyles.additionalWritingCanvas}`}
      style={{ "--board-private-dock-bottom": "7.5rem" } as CSSProperties}
    >
      <BoardPrivateNotes
        {...props}
        phase={phase}
        writing={writing}
        isDisconnected={false}
        boardInteractionBlocked={false}
        permissions={getBoardPermissions(phase)}
        privateNotes={NOTES}
        ownNotes={NOTES}
        isDraggingNote={false}
        hasMoveHistory={false}
        rollbackRevision={0}
        noteCreationPending={false}
        toolbarRef={toolbarRef}
        selectedNoteId={null}
        onSelect={fn()}
        onAddPrivateNote={fn(() => null)}
        onPrivateNoteContentChange={fn()}
        onPrivateNoteDelete={fn()}
        onPrivateNoteDragStart={fn()}
        onPrivateNotePublishToView={fn()}
      />
    </div>
  );
}

// マイ付箋の置き場。ステップと画面の幅で、広い枠・右の欄・下のシート・1 列の帯を出し分ける。
const meta = {
  title: "Room/BoardPrivateNotes",
  component: Playground,
  parameters: { layout: "fullscreen" },
  args: { phase: buildPhaseStep(1, 1), isPhoneBoard: false },
} satisfies Meta<typeof Playground>;

export default meta;
type Story = StoryObj<typeof meta>;

const phone = { viewport: { defaultViewport: "mobile1" } };

/** 個人のステップの広い枠。 */
export const Writing: Story = {};
/** 共有の後に書き足す間。下にたたんで置く。 */
export const AdditionalWriting: Story = { args: { isAdditionalWriting: true } };
/** 共有ステップの右の欄。自分の番。 */
export const Sharing: Story = {
  args: {
    phase: buildPhaseStep(2, 1),
    canPublishPrivateNote: true,
    isOwnSharingTurn: true,
  },
};
/** スマホ縦の共有。自分の番だけ、下に 1 列で並べる。 */
export const PhoneOwnTurn: Story = {
  args: { ...Sharing.args, isPhoneBoard: true },
  parameters: phone,
};
/** スマホ縦の 2 軸マップ。置き先を選ぶので、下のシートのまま。 */
export const PhoneMapSheet: Story = {
  args: { ...Sharing.args, phase: buildPhaseStep(2, 3), isPhoneBoard: true },
  parameters: phone,
};
