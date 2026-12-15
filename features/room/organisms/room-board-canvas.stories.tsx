import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  type ComponentProps,
  type ComponentType,
  createRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { expect, fireEvent, fn, within } from "storybook/test";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type {
  ClientMessage,
  MoveReceipt,
  ProtocolNote,
  ServerMessage,
  SharingState,
} from "@/contracts/room-protocol";
import {
  buildDecision,
  buildMembers,
  buildNote,
  buildNotes,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { canPublishNoteInTurn } from "@/contracts/sharing";
import { useRoomNotes } from "@/features/notes";
import { getBoardPermissions } from "../logic/board-permissions";
import { fitCanvasCamera } from "../logic/canvas-camera";
import type { RenderedRemoteCursorPresence } from "../logic/cursor-presence";
import { getIdeaMapWorldLayout } from "../logic/idea-value-feasibility-map";
import {
  IDEA_MAP_FIT_PADDING,
  useCanvasCamera,
} from "../logic/use-canvas-camera";
import { useRoomBoardInteractions } from "../logic/use-room-board-interactions";
import { RoomBoardCanvas } from "./room-board-canvas";
import { buildMovePerformanceNotes } from "./room-board-canvas.fixture";

type RoomBoardCanvasStoryProps = {
  ackDelayMs?: number;
  sharing?: SharingState | null;
} & Omit<
  ComponentProps<typeof RoomBoardCanvas>,
  "boardScrollerRef" | "ideaMapPlaneRef" | "privateToolbarRef"
>;

const STEP_1_1 = buildPhaseStep(1);
const STEP_1_2 = buildPhaseStep(2);
const STEP_1_3 = buildPhaseStep(3);
const STEP_1_4 = buildPhaseStep(4);
const STEP_1_5 = buildPhaseStep(5);
const STEP_3_2 = buildPhaseStep(2, 3);
const GUIDANCE_USER = "11111111-1111-4111-8111-111111111111";
const GUIDANCE_SHARING = buildSharingState({
  order: buildMembers(3, GUIDANCE_USER),
  status: "active",
  currentIndex: 0,
});
const REMOTE_CURSORS: RenderedRemoteCursorPresence[] = [
  {
    userId: "22222222-2222-4222-8222-222222222222",
    name: "Taro Yamada",
    color: "green",
    x: 120,
    y: 180,
    draggingNoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    lastSeenAt: Date.now(),
    isIdle: false,
  },
  {
    userId: "33333333-3333-4333-8333-333333333333",
    name: "A Participant With An Extremely Long Display Name",
    color: "zinc",
    x: 120,
    y: 180,
    draggingNoteId: null,
    lastSeenAt: Date.now() - 10_000,
    isIdle: true,
  },
  ...(["blue", "pink", "orange", "purple"] as const).map((color, index) => ({
    userId: `${index + 4}${"0".repeat(7)}-0000-4000-8000-000000000000`,
    name: `Member ${index + 4}`,
    color,
    x: 300 + index * 140,
    y: 120 + index * 80,
    draggingNoteId: null,
    lastSeenAt: Date.now(),
    isIdle: false,
  })),
];

function RoomBoardCanvasWithLocalRefs(props: RoomBoardCanvasStoryProps) {
  const boardScrollerRef = useRef<HTMLDivElement>(null);
  const ideaMapPlaneRef = useRef<HTMLDivElement>(null);
  const privateToolbarRef = useRef<HTMLDivElement>(null);
  return (
    <RoomBoardCanvas
      {...props}
      boardScrollerRef={boardScrollerRef}
      ideaMapPlaneRef={ideaMapPlaneRef}
      privateToolbarRef={privateToolbarRef}
    />
  );
}

const meta = {
  title: "Room/RoomBoardCanvas",
  component: RoomBoardCanvasWithLocalRefs,
  render: (args) => <RoomBoardCanvasWithLocalRefs {...args} />,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    notes: buildNotes(3),
    groups: [],
    phase: STEP_1_1,
    decision: null,
    permissions: getBoardPermissions(STEP_1_1),

    privateNotes: [],
    selectedNoteId: null,
    draggingNoteId: null,
    isDisconnected: false,
    boardInteractionBlocked: false,
    ideaMapSizeLevel: 0,
    ideaMapSizeInitialized: true,
    ideaMapIsDragging: false,
    onIdeaMapResize: fn(),
    voteRemaining: { subjective: 5, objective: 10 },
    selectedVoteKind: null,
    pendingVoteOperations: [],
    dragGhost: null,
    camera: { x: 0, y: 0, zoom: 1 },
    gridStyle: {},
    isPanning: false,
    onCanvasPointerDown: fn(),
    onCanvasPointerMove: fn(),
    onCanvasPointerEnd: fn(),
    onPresencePointerMove: fn(),
    onPresencePointerLeave: fn(),
    onZoomIn: fn(),
    onZoomOut: fn(),
    onResetZoom: fn(),
    onFitToNotes: fn(),
    onSelect: fn(),
    onNoteDragStart: fn(),
    onNoteContentChange: fn(),
    onNoteDelete: fn(),
    onNoteExclude: fn(),
    onNoteRestore: fn(),
    onNoteVote: fn(),
    onNoteVoteRemove: fn(),
    onNoteVoteStickerRemove: fn(),
    onNoteVoteStickerDragStart: fn(),
    isAdoptMode: false,
    adoptionFocusNoteId: null,
    onAdoptionFocusChange: fn(),
    onAdoptNote: fn(),
    onGroupCreate: fn(),
    onGroupUpdateName: fn(),
    onAddPrivateNote: fn(),
    onPrivateNoteContentChange: fn(),
    onPrivateNoteDelete: fn(),
    onPrivateNoteDragStart: fn(),
    remoteCursors: [],
  },
  decorators: [
    (Story) => (
      <div style={{ display: "flex", height: "80vh", padding: 16 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RoomBoardCanvasWithLocalRefs>;

export default meta;
type Story = StoryObj<typeof meta>;

// success相当: 付箋が配置されている状態。
export const WithNotes: Story = {};

function ClickToFrontPreview({ args }: { args: RoomBoardCanvasStoryProps }) {
  const [notes, setNotes] = useState(args.notes);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  return (
    <RoomBoardCanvasWithLocalRefs
      {...args}
      notes={notes}
      selectedNoteId={selectedNoteId}
      onSelect={(noteId) => {
        setSelectedNoteId(noteId);
        if (noteId === null) return;
        const nextStackOrder =
          Math.max(...notes.map(({ stackOrder }) => stackOrder)) + 1;
        setNotes((current) =>
          current.map((note) =>
            note.id === noteId ? { ...note, stackOrder: nextStackOrder } : note,
          ),
        );
      }}
    />
  );
}

// 重なった付箋をクリックすると、選択解除後も最前面の順序が維持される状態。
export const ClickToFront: Story = {
  args: {
    phase: STEP_1_2,
    permissions: getBoardPermissions(STEP_1_2),
    notes: [
      buildNote({
        id: "note-back",
        content: "クリックすると手前に来る付箋",
        x: 120,
        y: 90,
        stackOrder: 1,
      }),
      buildNote({
        id: "note-front",
        content: "最初は手前にある付箋",
        x: 240,
        y: 170,
        stackOrder: 2,
      }),
    ],
  },
  render: (args) => <ClickToFrontPreview args={args} />,
};

// empty相当: まだ誰も付箋を置いていない状態。
export const Empty: Story = {
  args: {
    notes: [],
  },
};

// 近接する付箋がグループ枠にまとまっている状態。
export const Grouped: Story = {
  args: {
    phase: STEP_1_3,
    permissions: getBoardPermissions(STEP_1_3),
    notes: [
      buildNote({ id: "note-1", x: 100, y: 100 }),
      buildNote({ id: "note-2", x: 350, y: 100 }),
    ],
    groups: [{ id: "g1", name: "課題グループ", noteIds: ["note-1", "note-2"] }],
  },
};

// 分類後に所属付箋を離して配置しても、保存したグループ名と所属を表示する。
export const ResultWithSeparatedGroupMembers: Story = {
  args: {
    phase: buildPhaseStep(5),
    permissions: getBoardPermissions(buildPhaseStep(5)),
    notes: [
      buildNote({ id: "note-1", content: "課題Aの付箋1", x: 100, y: 100 }),
      buildNote({ id: "note-2", content: "課題Aの付箋2", x: 700, y: 100 }),
      buildNote({ id: "note-3", content: "無所属の付箋", x: 950, y: 100 }),
    ],
    groups: [{ id: "g1", name: "課題A", noteIds: ["note-1", "note-2"] }],
  },
};

const overlappingVotes = (subjective: number, objective: number) => ({
  subjective: { count: subjective, votedByMe: false, ownCount: 0 },
  objective: { count: objective, votedByMe: false, ownCount: 0 },
});
// 密に並んで重なった付箋。票の札はどれも右下に貼り、隣の付箋に掛かる札だけ縁取って前に出る。
const OVERLAPPING_VOTED_NOTES = [
  buildNote({
    id: "dense-1",
    content: "駅前にベンチを増やす",
    x: 300,
    y: 100,
    color: "blue",
    stackOrder: 1,
    dotVotes: overlappingVotes(3, 1),
  }),
  buildNote({
    id: "dense-2",
    content: "雨の日の傘の貸し出し",
    x: 350,
    y: 200,
    color: "pink",
    stackOrder: 2,
    dotVotes: overlappingVotes(0, 4),
  }),
  buildNote({
    id: "dense-3",
    content: "朝の通学路のあいさつ運動",
    x: 310,
    y: 300,
    color: "green",
    stackOrder: 3,
    dotVotes: overlappingVotes(2, 0),
  }),
  buildNote({
    id: "dense-4",
    content: "図書室を夜まで開ける",
    x: 620,
    y: 120,
    color: "yellow",
    stackOrder: 4,
    dotVotes: overlappingVotes(8, 20),
  }),
];

export const ResultVoteBadgesOnOverlappingNotes: Story = {
  args: {
    phase: buildPhaseStep(5),
    permissions: getBoardPermissions(buildPhaseStep(5)),
    notes: OVERLAPPING_VOTED_NOTES,
  },
};

// ほぼ同じ所に重ねた 2 枚。札どうしがぶつかるので、左の付箋の札を下の辺に沿って左へずらす。
export const ResultVoteBadgesShiftedAlongBottomEdge: Story = {
  args: {
    phase: buildPhaseStep(5),
    permissions: getBoardPermissions(buildPhaseStep(5)),
    notes: [
      buildNote({
        id: "stack-back",
        content: "駅前にベンチを増やす",
        x: 300,
        y: 120,
        color: "blue",
        stackOrder: 1,
        dotVotes: overlappingVotes(0, 3),
      }),
      buildNote({
        id: "stack-front",
        content: "雨の日の傘の貸し出し",
        x: 340,
        y: 128,
        color: "yellow",
        stackOrder: 2,
        dotVotes: overlappingVotes(0, 3),
      }),
    ],
  },
};

// 2 種類の票が付いた付箋の重なり。左の組は半分重なり、左の付箋の札だけが左へずれる。真ん中の組は
// ほぼ同じ所にあって左に空きが無いので、左の付箋の札を右下のまま 1 段下へ送る。右の組は決定した付箋。
export const ResultVoteBadgesOfBothKindsStacked: Story = {
  args: {
    phase: buildPhaseStep(5),
    permissions: getBoardPermissions(buildPhaseStep(5)),
    decision: buildDecision({ noteId: "decided-front", phase: 5 }),
    notes: [
      buildNote({
        id: "half-front",
        content: "駅前にベンチを増やす",
        x: 80,
        y: 120,
        color: "blue",
        stackOrder: 2,
        dotVotes: overlappingVotes(2, 3),
      }),
      buildNote({
        id: "half-back",
        content: "雨の日の傘の貸し出し",
        x: 140,
        y: 130,
        color: "yellow",
        stackOrder: 1,
        dotVotes: overlappingVotes(2, 3),
      }),
      buildNote({
        id: "same-front",
        content: "図書室を夜まで開ける",
        x: 440,
        y: 120,
        color: "blue",
        stackOrder: 4,
        dotVotes: overlappingVotes(2, 3),
      }),
      buildNote({
        id: "same-back",
        content: "空き教室を自習に使う",
        x: 450,
        y: 124,
        color: "yellow",
        stackOrder: 3,
        dotVotes: overlappingVotes(2, 3),
      }),
      buildNote({
        id: "decided-front",
        content: "学食の混み具合を見せる",
        x: 760,
        y: 120,
        color: "blue",
        stackOrder: 6,
        dotVotes: overlappingVotes(2, 3),
      }),
      buildNote({
        id: "decided-back",
        content: "部室の予約をまとめる",
        x: 790,
        y: 130,
        color: "yellow",
        stackOrder: 5,
        dotVotes: overlappingVotes(2, 3),
      }),
    ],
  },
};

export const ResultVoteBadgesOnOverlappingBubbles: Story = {
  args: {
    phase: buildPhaseStep(5),
    permissions: getBoardPermissions(buildPhaseStep(5)),
    noteStyle: "bubble",
    notes: OVERLAPPING_VOTED_NOTES.map((note, index) => ({
      ...note,
      y: 100 + index * 40,
    })),
  },
};

// 右下が隣の付箋に掛かり、下の隣を決定して前に出した付箋（札は付箋より前の層に描くので隠れない）、
// 票の多い付箋、横に並ぶ 2 枚、票のある除外した付箋（札も付箋と同じく弱める）を並べる。
export const ResultVoteBadgesSurroundedByDecidedNote: Story = {
  args: {
    phase: buildPhaseStep(5),
    permissions: getBoardPermissions(buildPhaseStep(5)),
    decision: buildDecision({ noteId: "surround-below", phase: 5 }),
    notes: [
      buildNote({
        id: "surround-center",
        content: "会議の前に議題を集める",
        x: 300,
        y: 200,
        color: "yellow",
        stackOrder: 2,
        dotVotes: overlappingVotes(1, 1),
      }),
      buildNote({
        id: "surround-above",
        content: "議事録を一か所に残す",
        x: 280,
        y: 60,
        color: "blue",
        stackOrder: 3,
      }),
      buildNote({
        id: "surround-below",
        content: "資料を探さずに済ませる",
        x: 280,
        y: 340,
        color: "green",
        stackOrder: 1,
        dotVotes: overlappingVotes(0, 2),
      }),
      buildNote({
        id: "surround-many",
        content: "担当を会議中に決める",
        x: 620,
        y: 80,
        color: "pink",
        stackOrder: 4,
        dotVotes: overlappingVotes(3, 9),
      }),
      buildNote({
        id: "surround-left",
        content: "決めたことを読み返す",
        x: 620,
        y: 300,
        color: "yellow",
        stackOrder: 5,
        dotVotes: overlappingVotes(1, 1),
      }),
      buildNote({
        id: "surround-right",
        content: "次の会議で振り返る",
        x: 830,
        y: 300,
        color: "yellow",
        stackOrder: 6,
        dotVotes: overlappingVotes(0, 1),
      }),
      buildNote({
        id: "surround-excluded",
        content: "毎回の会議を録画する",
        x: 1000,
        y: 100,
        color: "pink",
        stackOrder: 8,
        excluded: true,
        dotVotes: overlappingVotes(1, 0),
      }),
      buildNote({
        id: "surround-corner",
        content: "宿題を一覧にする",
        x: 1000,
        y: 440,
        color: "blue",
        stackOrder: 7,
      }),
    ],
  },
};

// Step 1-2 では永続グループが存在しても枠を表示しない。
export const GroupsHiddenBeforeGrouping: Story = {
  args: {
    phase: STEP_1_2,
    notes: [
      buildNote({ id: "note-1", x: 100, y: 100 }),
      buildNote({ id: "note-2", x: 350, y: 100 }),
    ],
    groups: [{ id: "g1", name: "課題グループ", noteIds: ["note-1", "note-2"] }],
  },
};

// ツールバー発ドラッグの途中（ゴースト付箋が持ち上がって見える）。
export const DraggingGhost: Story = {
  args: {
    dragGhost: {
      note: buildNote({
        id: "ghost",
        color: "yellow",
        content: "運んでいる付箋",
      }),
      x: 240,
      y: 160,
    },
  },
};

// 2軸マップ上でも色に合う前景色を使い、白背景で読めるゴースト。
export const IdeaMapDraggingGhost: Story = {
  args: {
    phase: STEP_3_2,
    permissions: getBoardPermissions(STEP_3_2),
    camera: ideaMapStoryCamera(0),
    dragGhost: {
      note: buildNote({
        id: "idea-map-ghost",
        color: "blue",
        content: "2軸マップを移動中",
      }),
      x: 64,
      y: 72,
    },
  },
};

// マイ付箋ドックに付箋が並んでいる状態。
export const WithPrivateNotes: Story = {
  args: {
    privateNotes: buildNotes(2).map((note) => ({
      ...note,
      visibility: "private" as const,
    })),
  },
};

// 個人付箋をボードへドラッグしている途中。元の位置のプレースホルダーと掴んだ付箋を同時に確認する。
export const DraggingPrivateNote: Story = {
  args: {
    privateNotes: buildNotes(3).map((note) => ({
      ...note,
      visibility: "private" as const,
    })),
    privateDropPlaceholder: {
      noteId: "note-2",
    },
    dragPreview: {
      note: buildNote({
        id: "note-2",
        visibility: "private",
        content: "ボードへドラッグ中の個人付箋",
      }),
      left: 920,
      top: 280,
      width: 192,
      height: 144,
    },
  },
};

// error相当: 未接続中は付箋の操作が無効化される。
export const Disconnected: Story = {
  args: {
    isDisconnected: true,
    remoteCursors: [],
  },
};

// 多人数・同位置・長い名前・淡色・idle をまとめて視覚確認する。
export const ManyRemoteCursors: Story = {
  args: {
    phase: STEP_1_2,
    permissions: getBoardPermissions(STEP_1_2),
    remoteCursors: REMOTE_CURSORS,
  },
};

export const ReadyToDecide: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    isAdoptMode: true,
  },
};

export const ExcludedCandidate: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    notes: [
      buildNote({
        id: "note-1",
        content: "候補外でも同じ場所に残る",
        excluded: true,
      }),
      buildNote({ id: "note-2", content: "残っている候補", x: 360 }),
    ],
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = canvas.getAllByTestId("note-card");
    const excluded = cards.find((card) => card.dataset.noteId === "note-1");
    const active = cards.find((card) => card.dataset.noteId === "note-2");
    if (!excluded || !active) throw new Error("候補付箋が描画されていません");

    const excludedPaper = excluded.querySelector(
      '[data-slot="sticky-note-paper"]',
    );
    if (!excludedPaper) throw new Error("候補外の紙面が描画されていません");
    const excludedStyle = getComputedStyle(excludedPaper);
    await expect(excludedStyle.boxShadow).toBe("none");
    await expect(excludedStyle.borderTopWidth).toBe("1px");
    await expect(getComputedStyle(excluded).zIndex).toBe("0");
    await expect(getComputedStyle(active).zIndex).toBe("10");
    const excludedText = within(excluded).getByRole("textbox");
    // 候補外のラベルは本文内に置かず、通常付箋と同じ余白で本文を保つ。
    await expect(excludedText).toHaveValue(args.notes[0].content);
    await expect(getComputedStyle(excludedText).paddingTop).toBe(
      getComputedStyle(within(active).getByRole("textbox")).paddingTop,
    );

    const activeSurface = within(active).getByRole("button", { name: "付箋" });
    fireEvent.contextMenu(activeSurface);
    await expect(args.onNoteExclude).not.toHaveBeenCalled();
    await expect(
      within(canvasElement.ownerDocument.body).getByRole("menuitem", {
        name: "除外する",
      }),
    ).toBeVisible();
  },
};

export const NoCandidates: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    notes: buildNotes(2).map((note) => ({ ...note, excluded: true })),
  },
};

export const Decided: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    decision: buildDecision({
      noteId: "note-1",
      decidedBy: "11111111-1111-4111-8111-111111111111",
    }),
  },
};

function TwoClientAdoptionFocusPreview({
  args,
}: {
  args: RoomBoardCanvasStoryProps;
}) {
  const [adoptionFocusNoteId, setAdoptionFocusNoteId] = useState<string | null>(
    null,
  );
  const client = (isSelecting: boolean) => (
    <RoomBoardCanvas
      {...args}
      isAdoptMode={isSelecting}
      adoptionFocusNoteId={adoptionFocusNoteId}
      onAdoptionFocusChange={setAdoptionFocusNoteId}
      boardScrollerRef={createRef<HTMLDivElement>()}
      ideaMapPlaneRef={createRef<HTMLDivElement>()}
      privateToolbarRef={createRef<HTMLDivElement>()}
    />
  );

  return (
    <div className="grid h-[70vh] w-full grid-cols-2 gap-4">
      <section
        aria-label="選択操作のクライアント"
        className="flex min-h-0 flex-col"
      >
        <h2 className="mb-2 text-sm font-bold">操作中の参加者</h2>
        {client(true)}
      </section>
      <section
        aria-label="参加者クライアント"
        className="flex min-h-0 flex-col"
      >
        <h2 className="mb-2 text-sm font-bold">参加者</h2>
        {client(false)}
      </section>
    </div>
  );
}

export const TwoClientSharedAdoptionFocus: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    notes: [buildNote({ id: "note-1", content: "共有中の候補", x: 40, y: 80 })],
  },
  render: (args) => <TwoClientAdoptionFocusPreview args={args} />,
};

function TwoClientAdoptionReselectionPreview({
  args,
}: {
  args: RoomBoardCanvasStoryProps;
}) {
  const [isAdoptMode, setIsAdoptMode] = useState(true);
  const [adoptionFocusNoteId, setAdoptionFocusNoteId] = useState<string | null>(
    null,
  );
  const client = (isSelecting: boolean) => (
    <RoomBoardCanvas
      {...args}
      isAdoptMode={isSelecting && isAdoptMode}
      adoptionFocusNoteId={adoptionFocusNoteId}
      onAdoptionFocusChange={setAdoptionFocusNoteId}
      onAdoptNote={() => {
        setAdoptionFocusNoteId(null);
        setIsAdoptMode(false);
      }}
      boardScrollerRef={createRef<HTMLDivElement>()}
      ideaMapPlaneRef={createRef<HTMLDivElement>()}
      privateToolbarRef={createRef<HTMLDivElement>()}
    />
  );

  return (
    <div className="flex h-[70vh] w-full flex-col gap-3">
      {!isAdoptMode ? (
        <button
          type="button"
          className="self-start rounded border px-3 py-2 text-sm"
          onClick={() => setIsAdoptMode(true)}
        >
          確定を取り消して選び直す
        </button>
      ) : null}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4">
        <section
          aria-label="選択操作のクライアント"
          className="flex min-h-0 flex-col"
        >
          <h2 className="mb-2 text-sm font-bold">操作中の参加者</h2>
          {client(true)}
        </section>
        <section
          aria-label="参加者クライアント"
          className="flex min-h-0 flex-col"
        >
          <h2 className="mb-2 text-sm font-bold">参加者</h2>
          {client(false)}
        </section>
      </div>
    </div>
  );
}

export const TwoClientAdoptionReselection: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    notes: [
      buildNote({ id: "note-1", content: "前回選んだ候補", x: 40, y: 80 }),
      buildNote({ id: "note-2", content: "今回選ぶ候補", x: 300, y: 80 }),
    ],
  },
  render: (args) => <TwoClientAdoptionReselectionPreview args={args} />,
};

const STEP_3_5 = buildPhaseStep(5, 3);

export const TwoClientSharedIdeaAdoptionFocus: Story = {
  args: {
    phase: STEP_3_5,
    permissions: getBoardPermissions(STEP_3_5),
    // 2つのクライアントを横に並べるので、半分の幅の枠にマップを収める。
    camera: ideaMapStoryCamera(0, { width: 600, height: 440 }),
    notes: [
      buildNote({ id: "note-1", content: "共有中のアイデア", x: 50, y: 50 }),
    ],
  },
  render: (args) => <TwoClientAdoptionFocusPreview args={args} />,
};

// Step1-1: 個人で付箋を書く
export const Step1Writing: Story = {
  args: {
    phase: STEP_1_1,
    permissions: getBoardPermissions(STEP_1_1),
  },
};

// 開閉前後で右下の案内が動かないことを比較する。
export const Step1WritingCollapsed: Story = {
  ...Step1Writing,
  play: async ({ canvasElement }) => {
    await fireEvent.click(
      within(canvasElement).getByRole("button", { name: "マイ付箋を閉じる" }),
    );
  },
};

// Step1-2: 共有・移動
export const Step1Sharing: Story = {
  args: {
    phase: STEP_1_2,
    permissions: getBoardPermissions(STEP_1_2),
  },
};

// Step1-3: グループ化
export const Step1Grouping: Story = {
  args: {
    phase: STEP_1_3,
    permissions: getBoardPermissions(STEP_1_3),
    groups: [
      {
        id: "g1",
        name: "課題グループ",
        noteIds: ["note-1", "note-2"],
      },
    ],
  },
};

// Step1-4: 投票
export const Step1Voting: Story = {
  args: {
    phase: STEP_1_4,
    permissions: getBoardPermissions(STEP_1_4),
  },
};

// Step1-5: 結果確認
export const Step1Result: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    isAdoptMode: true,
  },
};

// Step3-2: 共有済みアイデアを2軸マップへ配置し、マイ付箋から追加共有する。
export const Step3SharingBoard: Story = {
  args: {
    phase: STEP_3_2,
    permissions: getBoardPermissions(STEP_3_2),
    camera: ideaMapStoryCamera(0),
    privateNotes: [
      buildNote({
        id: "private-sharing-idea",
        visibility: "private",
        content: "共有前のアイデア",
      }),
    ],
    notes: [
      buildNote({
        id: "shared-idea-a",
        content: "問い合わせを簡単にする",
        x: 35,
        y: 72,
      }),
      buildNote({
        id: "shared-idea-b",
        content: "申請状況を見えるようにする",
        x: 68,
        y: 35,
      }),
    ],
  },
};

// Step3-3: 3-2の配置を引き継いだ2軸マップだけを表示する。
export const Step3IdeaMap: Story = {
  args: {
    phase: buildPhaseStep(3, 3),
    permissions: getBoardPermissions(buildPhaseStep(3, 3)),
    camera: ideaMapStoryCamera(1),
    notes: [
      buildNote({
        id: "idea-map-a",
        content: "問い合わせを簡単にする",
        x: 35,
        y: 72,
      }),
      buildNote({
        id: "idea-map-b",
        content: "申請状況を見えるようにする",
        x: 68,
        y: 35,
      }),
      buildNote({
        id: "idea-map-placed",
        content: "自動で通知する",
        x: 68,
        y: 74,
      }),
    ],
    ideaMapSizeLevel: 1,
    ideaMapSizeInitialized: true,
  },
};

const ideaMapViewportArgs = {
  phase: buildPhaseStep(3, 3),
  permissions: getBoardPermissions(buildPhaseStep(3, 3)),
  notes: [
    buildNote({ id: "map-left", content: "アイデア A", x: 25, y: 25 }),
    buildNote({ id: "map-right", content: "アイデア B", x: 75, y: 75 }),
  ],
  camera: ideaMapStoryCamera(0),
};

// マップはボードの原点を中心に置く。固定カメラのStoryは、枠いっぱいに収めたカメラで見せる。
function ideaMapStoryCamera(
  sizeLevel: number,
  viewport = { width: 1248, height: 688 },
) {
  return fitCanvasCamera(
    getIdeaMapWorldLayout(sizeLevel).bounds,
    viewport,
    IDEA_MAP_FIT_PADDING,
  );
}
const IDEA_MAP_CAMERA = ideaMapStoryCamera(4);
const IDEA_MAP_VIEWPORT = [
  (Story: ComponentType) => (
    <div className="flex h-[720px] w-[1280px] p-4">
      <Story />
    </div>
  ),
];

function buildIdeaMapPreviewNotes(
  count: number,
  layout: "spread" | "concentrated",
) {
  return buildNotes(count).map((note, index) => {
    if (layout === "spread") {
      const columns = 8;
      return {
        ...note,
        content: `アイデア ${index + 1}`,
        x: 25 + (index % columns) * (50 / (columns - 1)),
        y: 25 + Math.floor(index / columns) * 12.5,
      };
    }
    return {
      ...note,
      content: `集中した案 ${index + 1}`,
      x: 40 + (index % 8) * 2.8,
      y: 40 + Math.floor(index / 8) * 3.5,
    };
  });
}

function HostIdeaMapResizePreview({
  args,
}: {
  args: RoomBoardCanvasStoryProps;
}) {
  const [sizeLevel, setSizeLevel] = useState(args.ideaMapSizeLevel ?? 0);
  return (
    <RoomBoardCanvasWithLocalRefs
      {...args}
      ideaMapSizeLevel={sizeLevel}
      ideaMapSizeInitialized
      onIdeaMapResize={setSizeLevel}
    />
  );
}

// 少数・多数・集中配置は同じ viewport と zoom で初期サイズを比較する。
export const IdeaMapFewNotes: Story = {
  name: "2軸マップ / 少数の付箋",
  args: {
    phase: buildPhaseStep(3, 3),
    permissions: getBoardPermissions(buildPhaseStep(3, 3)),
    notes: [
      buildNote({ id: "idea-left", content: "小さく試す", x: 8, y: 12 }),
      buildNote({ id: "idea-center", content: "使い方を教える", x: 50, y: 52 }),
      buildNote({ id: "idea-right", content: "自動化する", x: 92, y: 88 }),
    ],
    ideaMapSizeLevel: 4,
    camera: IDEA_MAP_CAMERA,
  },
  decorators: IDEA_MAP_VIEWPORT,
};

export const IdeaMapManyNotes: Story = {
  name: "2軸マップ / 多数の分散付箋",
  args: {
    phase: buildPhaseStep(3, 3),
    permissions: getBoardPermissions(buildPhaseStep(3, 3)),
    notes: buildIdeaMapPreviewNotes(40, "spread"),
    ideaMapSizeLevel: 4,
    camera: IDEA_MAP_CAMERA,
  },
  decorators: IDEA_MAP_VIEWPORT,
};

export const IdeaMapConcentratedNotes: Story = {
  name: "2軸マップ / 多数の集中付箋",
  args: {
    phase: buildPhaseStep(3, 3),
    permissions: getBoardPermissions(buildPhaseStep(3, 3)),
    notes: buildIdeaMapPreviewNotes(40, "concentrated"),
    ideaMapSizeLevel: 4,
    camera: IDEA_MAP_CAMERA,
  },
  decorators: IDEA_MAP_VIEWPORT,
};

// 全体表示で縮小しても、長い本文を画面上12pxで読み、入りきらない分は「…」で省く。
export const IdeaMapLongNotesZoomedOut: Story = {
  name: "2軸マップ / 縮小した全体表示で長い本文を読む",
  args: {
    phase: buildPhaseStep(4, 3),
    permissions: getBoardPermissions(buildPhaseStep(4, 3)),
    notes: buildIdeaMapPreviewNotes(12, "spread").map((note, index) => ({
      ...note,
      content: `${index + 1}. 空き時間カレンダー共有：友達と予定を合わせて、授業の合間に一緒に勉強できる`,
    })),
    ideaMapSizeLevel: 0,
    camera: { ...ideaMapStoryCamera(0), zoom: 0.5 },
  },
  decorators: IDEA_MAP_VIEWPORT,
};

export const HostCanResizeIdeaMap: Story = {
  name: "2軸マップ / 操作中の参加者が広さを調整",
  args: {
    phase: buildPhaseStep(3, 3),
    permissions: getBoardPermissions(buildPhaseStep(3, 3)),
    notes: [
      buildNote({ id: "resize-a", content: "価値を広げる", x: 20, y: 30 }),
      buildNote({ id: "resize-b", content: "早く試す", x: 76, y: 72 }),
    ],
    ideaMapSizeLevel: 2,
    camera: IDEA_MAP_CAMERA,
  },
  decorators: IDEA_MAP_VIEWPORT,
  render: (args) => <HostIdeaMapResizePreview args={args} />,
};

export const ParticipantIdeaMap: Story = {
  name: "2軸マップ / 参加者には広さ操作を表示しない",
  args: {
    ...HostCanResizeIdeaMap.args,
  },
  decorators: IDEA_MAP_VIEWPORT,
};

export const IdeaMapZoom50: Story = {
  args: {
    ...ideaMapViewportArgs,
    camera: { ...ideaMapStoryCamera(0), zoom: 0.5 },
  },
};

export const IdeaMapZoom200: Story = {
  args: {
    ...ideaMapViewportArgs,
    camera: { ...ideaMapStoryCamera(0), zoom: 2 },
  },
};

// カメラと本文を接続した読む体験。共有保存は実接続で別途確認する。
function NoteReadingPreview({ args }: { args: RoomBoardCanvasStoryProps }) {
  const [notes, setNotes] = useState(args.notes);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const boardScrollerRef = useRef<HTMLDivElement>(null);
  const ideaMapPlaneRef = useRef<HTMLDivElement>(null);
  const privateToolbarRef = useRef<HTMLDivElement>(null);
  const camera = useCanvasCamera({
    viewportRef: boardScrollerRef,
    notes,
    fitViewport:
      args.phase.kind === "step" &&
      args.phase.phase === 3 &&
      args.phase.step >= 2,
  });
  return (
    <RoomBoardCanvas
      {...args}
      notes={notes}
      selectedNoteId={selectedNoteId}
      boardScrollerRef={boardScrollerRef}
      ideaMapPlaneRef={ideaMapPlaneRef}
      privateToolbarRef={privateToolbarRef}
      camera={camera.camera}
      displayZoom={camera.displayZoom}
      gridStyle={camera.gridStyle}
      isPanning={camera.isPanning}
      onCanvasPointerDown={camera.handlePointerDown}
      onCanvasPointerMove={camera.handlePointerMove}
      onCanvasPointerEnd={camera.handlePointerEnd}
      onZoomIn={camera.zoomIn}
      onZoomOut={camera.zoomOut}
      onResetZoom={camera.resetZoom}
      onFitToNotes={camera.fitToNotes}
      onSelect={setSelectedNoteId}
      onNoteContentChange={(noteId, content) => {
        setNotes((current) =>
          current.map((note) =>
            note.id === noteId ? { ...note, content } : note,
          ),
        );
      }}
    />
  );
}

// 本流の板の付箋は書いた本人だけが直せる。読む人が自分で書いた付箋を、その場で直して読む。
const NOTE_READER = "11111111-1111-4111-8111-111111111111";

export const InteractiveNoteReading: Story = {
  args: {
    currentUserId: NOTE_READER,
    notes: [
      buildNote({
        authorId: NOTE_READER,
        content: "読む本文",
        fontSize: 16,
        x: 800,
        y: 500,
      }),
    ],
    phase: STEP_1_2,
    permissions: getBoardPermissions(STEP_1_2),
  },
  render: (args) => <NoteReadingPreview args={args} />,
};

export const InteractiveIdeaMapReading: Story = {
  ...InteractiveNoteReading,
  args: {
    notes: [
      buildNote({
        authorId: NOTE_READER,
        content: `${"全文を順に読む。".repeat(250).slice(0, 1998)}末尾`,
        fontSize: 24,
        x: 50,
        y: 50,
      }),
    ],
    phase: STEP_3_2,
    permissions: getBoardPermissions(STEP_3_2),
    camera: ideaMapStoryCamera(0),
  },
};

// 本番のカメラでパン・ズームし、長い軸名を大小のマップで確認する。
export const SmallMapAxisReading: Story = {
  name: "価値 × 実現のしやすさ / 小さいマップの軸を読む",
  args: {
    ...ideaMapViewportArgs,
    ideaMapSizeLevel: 0,
  },
  render: (args) => <NoteReadingPreview args={args} />,
};

export const LargeMapAxisReading: Story = {
  ...SmallMapAxisReading,
  name: "価値 × 実現のしやすさ / 大きいマップの軸を読む",
  args: {
    ...SmallMapAxisReading.args,
    ideaMapSizeLevel: 15,
  },
};

// 本番で採用領域(旧z-50)を付箋が覆った状態。順序は枚数ではなく操作履歴で増える。
function adoptionLayeringNotes(isMap: boolean) {
  return [
    buildNote({
      id: "layer-back",
      content: "奥の候補",
      x: isMap ? 40 : 260,
      y: isMap ? 55 : 180,
      stackOrder: 58,
    }),
    buildNote({
      id: "layer-front",
      content: "手前の候補",
      x: isMap ? 43 : 340,
      y: isMap ? 53 : 210,
      stackOrder: 2_147_483_646,
    }),
    buildNote({
      id: "layer-excluded",
      content: "候補外",
      x: isMap ? 43 : 340,
      y: isMap ? 53 : 210,
      stackOrder: 2_147_483_647,
      excluded: true,
    }),
  ];
}

function AdoptionLayeringPreview({
  args,
}: {
  args: RoomBoardCanvasStoryProps;
}) {
  const [adoptedId, setAdoptedId] = useState<string | null>(null);
  return (
    <div className="flex h-full w-full flex-col">
      <p role="status">
        {adoptedId
          ? `採用済み: ${args.notes.find((note) => note.id === adoptedId)?.content}`
          : "採用前"}
      </p>
      <RoomBoardCanvasWithLocalRefs
        {...args}
        isAdoptMode={!adoptedId}
        decision={
          adoptedId
            ? buildDecision({
                noteId: adoptedId,
                phase: args.phase.kind === "step" ? args.phase.phase : 1,
              })
            : null
        }
        onAdoptNote={(noteId) => {
          args.onAdoptNote(noteId);
          setAdoptedId(noteId);
        }}
      />
    </div>
  );
}

export const AdoptionAfterRepeatedOperations: Story = {
  args: {
    phase: STEP_1_5,
    permissions: getBoardPermissions(STEP_1_5),
    notes: adoptionLayeringNotes(false),
  },
  render: (args) => <AdoptionLayeringPreview args={args} />,
};

export const HmwAdoptionAfterRepeatedOperations: Story = {
  ...AdoptionAfterRepeatedOperations,
  args: {
    ...AdoptionAfterRepeatedOperations.args,
    phase: buildPhaseStep(4, 2),
    permissions: getBoardPermissions(buildPhaseStep(4, 2)),
  },
};

export const MapAdoptionAfterRepeatedOperations: Story = {
  ...AdoptionAfterRepeatedOperations,
  args: {
    phase: buildPhaseStep(5, 3),
    permissions: getBoardPermissions(buildPhaseStep(5, 3)),
    notes: adoptionLayeringNotes(true),
    camera: ideaMapStoryCamera(0, { width: 1280, height: 690 }),
  },
};

export const IdeaMapInitialAxes: Story = {
  name: "2軸マップ / 全体表示の軸ラベル",
  args: {
    ...ideaMapViewportArgs,
    camera: ideaMapStoryCamera(0, { width: 1408, height: 968 }),
  },
  decorators: [
    (Story) => (
      <div className="flex h-[1000px] w-[1440px] p-4">
        <Story />
      </div>
    ),
  ],
};

export const IdeaMapMarginCursors: Story = {
  args: {
    ...ideaMapViewportArgs,
    camera: IDEA_MAP_CAMERA,
    remoteCursors: [
      { x: -10, y: 50, name: "左余白" },
      { x: 110, y: 50, name: "右余白" },
      { x: 50, y: 110, name: "上余白" },
      { x: 50, y: -10, name: "下余白" },
    ].map((cursor, index) => ({
      ...cursor,
      userId: `22222222-2222-4222-8222-22222222222${index}`,
      color: "blue",
      draggingNoteId: null,
      lastSeenAt: 0,
      isIdle: false,
    })),
  },
  decorators: IDEA_MAP_VIEWPORT,
};

const CURSOR_LAYERING_NOTES = [
  buildNote({
    id: "cursor-back",
    content: "奥の付箋",
    x: 48,
    y: 50,
    stackOrder: 58,
  }),
  buildNote({
    id: "cursor-front",
    content: "手前の付箋",
    x: 50,
    y: 50,
    stackOrder: 2_000_000_000,
  }),
];
const LAYERING_CURSOR: RenderedRemoteCursorPresence = {
  userId: "22222222-2222-4222-8222-222222222222",
  name: "他の参加者",
  color: "green",
  x: 48,
  y: 53,
  draggingNoteId: null,
  lastSeenAt: 0,
  isIdle: false,
};

// 実際の付箋とカーソルを重ね、操作履歴と一時前面化による描画順を確認する。
export const IdeaMapCursorAboveHighStackNotes: Story = {
  args: {
    ...ideaMapViewportArgs,
    phase: STEP_3_2,
    permissions: getBoardPermissions(STEP_3_2),
    notes: CURSOR_LAYERING_NOTES,
    camera: IDEA_MAP_CAMERA,
    remoteCursors: [LAYERING_CURSOR],
  },
  render: (args) => <ClickToFrontPreview args={args} />,
  decorators: IDEA_MAP_VIEWPORT,
};

export const IdeaMapCursorAboveLocalDrag: Story = {
  ...IdeaMapCursorAboveHighStackNotes,
  args: {
    ...IdeaMapCursorAboveHighStackNotes.args,
    draggingNoteId: "cursor-back",
  },
};

export const IdeaMapCursorAboveRemoteDrag: Story = {
  ...IdeaMapCursorAboveHighStackNotes,
  args: {
    ...IdeaMapCursorAboveHighStackNotes.args,
    remoteCursors: [{ ...LAYERING_CURSOR, draggingNoteId: "cursor-back" }],
  },
};

const guidanceNotes = [
  buildNote({
    id: "guidance-first",
    authorId: GUIDANCE_USER,
    visibility: "private",
    content: "みんなが困っていること",
    x: 50,
    y: 50,
  }),
  buildNote({
    id: "guidance-second",
    authorId: GUIDANCE_USER,
    visibility: "private",
    content: "もう一つの考え",
    x: 270,
    y: 50,
  }),
];

// 本番のドラッグ処理に、保存と共有状態のローカル更新を接続した操作用の例。
// 実通信と非公開境界は container / Worker のテストで検証する。
function PrivateNoteGuidanceExample(args: RoomBoardCanvasStoryProps) {
  const { sharing, ...canvasArgs } = args;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState([...args.notes, ...args.privateNotes]);
  const [receipt, setReceipt] = useState<
    { operationId: string; noteId: string } | undefined
  >();
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const moveNote = (id: string, x: number, y: number) =>
    setNotes((current) =>
      current.map((note) => (note.id === id ? { ...note, x, y } : note)),
    );
  const interactions = useRoomBoardInteractions({
    notes: notes.filter((note) => note.visibility === "shared"),
    privateNotes: notes.filter((note) => note.visibility === "private"),
    currentUserId: GUIDANCE_USER,
    draggingNoteId,
    phase: args.phase,
    sharing,
    onNoteDragStart: setDraggingNoteId,
    onNoteDragMove: moveNote,
    onNoteDragEnd: (id, x, y) => {
      moveNote(id, x, y);
      setDraggingNoteId(null);
    },
    onNoteDragCancel: () => setDraggingNoteId(null),
    onPrivateNotePublish: (id, x, y) => {
      setNotes((current) =>
        current.map((note) =>
          note.id === id ? { ...note, visibility: "shared", x, y } : note,
        ),
      );
      setDraggingNoteId(null);
    },
    onCursorMove: () => {},
    onCursorLeave: () => {},
  });
  const updateContent = (id: string, content: string) => {
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setNotes((current) =>
      current.map((note) => (note.id === id ? { ...note, content } : note)),
    );
  };
  return (
    <div
      ref={interactions.boardRootRef}
      className="relative flex h-full w-full"
      onPointerMove={interactions.onPointerMove}
      onPointerUp={interactions.onPointerEnd}
      onPointerCancel={interactions.onPointerCancel}
    >
      <RoomBoardCanvas
        {...canvasArgs}
        {...interactions}
        canPublishPrivateNote={canPublishNoteInTurn(
          args.phase,
          sharing,
          GUIDANCE_USER,
        )}
        draggingNoteId={draggingNoteId}
        selectedNoteId={selectedNoteId}
        onSelect={setSelectedNoteId}
        noteCreationReceipt={receipt}
        onAddPrivateNote={(content = "") => {
          const operationId = crypto.randomUUID();
          const noteId = crypto.randomUUID();
          setNotes((current) => [
            ...current,
            buildNote({
              id: noteId,
              authorId: GUIDANCE_USER,
              visibility: "private",
              content,
              stackOrder:
                Math.max(-1, ...current.map((note) => note.stackOrder)) + 1,
            }),
          ]);
          setReceipt({ operationId, noteId });
          return operationId;
        }}
        draftValue={(id) => drafts[id]}
        onDraftChange={(id, content) =>
          setDrafts((current) => ({ ...current, [id]: content }))
        }
        onPrivateNoteContentChange={updateContent}
        onNoteContentChange={updateContent}
      />
    </div>
  );
}

export const PrivateGuidanceEmpty: Story = {
  args: { notes: [], privateNotes: [] },
  render: (args) => <PrivateNoteGuidanceExample {...args} />,
};
export const PrivateGuidanceMultiple: Story = {
  ...PrivateGuidanceEmpty,
  args: { ...PrivateGuidanceEmpty.args, privateNotes: guidanceNotes },
};
export const PrivateGuidanceSharing: Story = {
  ...PrivateGuidanceEmpty,
  args: {
    ...PrivateGuidanceMultiple.args,
    phase: STEP_1_2,
    permissions: getBoardPermissions(STEP_1_2),
    sharing: GUIDANCE_SHARING,
    expandPrivateNotesRequest: 1,
  },
};
// 自分の番にマイ付箋を出し終えた後の欄の案内（「次の人へ」へ向ける一文）。
export const PrivateGuidanceSharingAllShared: Story = {
  ...PrivateGuidanceSharing,
  args: {
    ...PrivateGuidanceSharing.args,
    notes: guidanceNotes.map((note) => ({
      ...note,
      visibility: "shared" as const,
    })),
    privateNotes: [],
  },
};
export const PrivateGuidanceDisconnected: Story = {
  ...PrivateGuidanceSharing,
  args: { ...PrivateGuidanceSharing.args, isDisconnected: true },
};
export const PrivateGuidanceVoting: Story = {
  ...PrivateGuidanceEmpty,
  args: {
    ...PrivateGuidanceEmpty.args,
    phase: STEP_1_4,
    permissions: getBoardPermissions(STEP_1_4),
    notes: guidanceNotes.map((note) => ({
      ...note,
      visibility: "shared" as const,
    })),
  },
};

export const PrivateGuidanceSharingHost: Story = {
  ...PrivateGuidanceSharing,
  args: { ...PrivateGuidanceSharing.args },
};

// 通信ACKを500ms遅らせた本番hookの操作用fixture。実DOの保証はWorkerテストで検証する。
function TransactionMovePreview({ args }: { args: RoomBoardCanvasStoryProps }) {
  const ackDelay = useRef(args.ackDelayMs ?? 500);
  ackDelay.current = args.ackDelayMs ?? 500;
  const receiver = useRef<(message: ServerMessage) => void>(() => {});
  const serverNotes = useRef(args.notes);
  const requests = useRef(
    new Map<
      string,
      {
        start: Extract<ClientMessage, { type: "note:move:start" }>;
        before: ProtocolNote[];
      }
    >(),
  );
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const send = useCallback((message: ClientMessage) => {
    if (message.type === "note:move:start") {
      requests.current.set(message.operationId, {
        start: message,
        before: serverNotes.current.filter((n) =>
          message.targets.some((t) => t.noteId === n.id),
        ),
      });
      timers.current.push(
        setTimeout(
          () =>
            receiver.current({
              type: "note:move:result",
              operationId: message.operationId,
              status: "active",
            }),
          ackDelay.current,
        ),
      );
    }
    if (message.type === "note:move:cancel") {
      requests.current.delete(message.operationId);
      receiver.current({
        type: "note:move:result",
        operationId: message.operationId,
        status: "cancelled",
      });
    }
    if (message.type !== "note:move:commit") return;
    const request = requests.current.get(message.operationId);
    if (!request) return;
    requests.current.delete(message.operationId);
    const after = request.before.map((n) => ({
      noteId: n.id,
      x: n.x + message.delta.x,
      y: n.y + message.delta.y,
      positionRevision: (n.positionRevision ?? 0) + 1,
      visibilityRevision: n.visibilityRevision ?? 0,
    }));
    serverNotes.current = serverNotes.current.map((note) => {
      const p = after.find((p) => p.noteId === note.id);
      return p ? { ...note, ...p } : note;
    });
    const receipt: MoveReceipt = {
      operationId: message.operationId,
      phaseRevision: request.start.expectedPhaseRevision,
      coordinateSpace: request.start.coordinateSpace,
      before: request.before.map((n) => ({
        noteId: n.id,
        x: n.x,
        y: n.y,
        positionRevision: n.positionRevision ?? 0,
        visibilityRevision: n.visibilityRevision ?? 0,
      })),
      after,
      groupsBefore: [],
      groupsAfter: [],
      groupRevisionBefore: 0,
      groupRevisionAfter: 0,
      mapRevision: 0,
      affected: after.map((p) => ({
        noteId: p.noteId,
        positionRevision: p.positionRevision,
        visibilityRevision: p.visibilityRevision,
      })),
      changed: message.delta.x !== 0 || message.delta.y !== 0,
    };
    receiver.current({
      type: "notes:moved",
      notes: serverNotes.current.filter((n) =>
        after.some((p) => p.noteId === n.id),
      ),
      groups: [],
      groupRevision: 0,
    });
    receiver.current({
      type: "note:move:result",
      operationId: message.operationId,
      status: "accepted",
      receipt,
    });
  }, []);
  const sendRoomNotes = useCallback(
    (message: ClientMessage): boolean => {
      send(message);
      return true;
    },
    [send],
  );
  const roomNotes = useRoomNotes({ send: sendRoomNotes });
  receiver.current = roomNotes.applyMessage;
  useEffect(() => {
    receiver.current({
      type: "snapshot",
      notes: args.notes,
      phase: args.phase,
      phaseRevision: 1,
      moveProtocolVersion: 1,
      groupRevision: 0,
      mapRevision: 0,
      members: [],

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: Date.now(),
    });
    return () => {
      for (const timer of timers.current) clearTimeout(timer);
    };
  }, [args.notes, args.phase]);
  const selectedIds = args.notes.slice(0, 3).map((note) => note.id);
  const interactions = useRoomBoardInteractions({
    notes: roomNotes.notes,
    privateNotes: [],
    currentUserId: "11111111-1111-4111-8111-111111111111",
    draggingNoteId: roomNotes.draggingNoteId,
    selectedNoteIds: selectedIds,
    movePending: roomNotes.movePending,
    onPendingMoveInterrupt: roomNotes.cancelNoteDrag,
    phase: args.phase,
    onNoteDragStart: roomNotes.startNoteDrag,
    onNoteDragMove: roomNotes.moveNote,
    onNoteDragEnd: roomNotes.endNoteDrag,
    onNoteDragCancel: roomNotes.cancelNoteDrag,
    onPrivateNotePublish: () => {},
    onCursorMove: () => {},
    onCursorLeave: () => {},
  });
  return (
    <div
      ref={interactions.boardRootRef}
      className="relative flex h-full w-full"
      onPointerMove={interactions.onPointerMove}
      onPointerUp={interactions.onPointerEnd}
      onPointerCancel={interactions.onPointerCancel}
    >
      <RoomBoardCanvas
        {...args}
        {...interactions}
        onNotePointerCaptureLost={interactions.onPointerCaptureLost}
        notes={roomNotes.notes}
        movePreviews={roomNotes.movePreviews}
        selectedNoteId={selectedIds[0] ?? null}
        // 画面と同じく選択中の全付箋を渡し、一緒に動く付箋を遅らせない。
        selectedNoteIds={selectedIds}
        draggingNoteId={roomNotes.draggingNoteId}
        onNoteDragStart={interactions.onNoteDragStart}
      />
    </div>
  );
}
export const TransactionMove100Notes: Story = {
  name: "移動transaction / 100枚・先頭3枚固定集合・ACK500ms",
  args: {
    ackDelayMs: 500,
    notes: buildMovePerformanceNotes("canvas"),
    phase: STEP_1_2,
    permissions: getBoardPermissions(STEP_1_2),
  },
  render: (args) => <TransactionMovePreview args={args} />,
};
export const TransactionMove100MapNotes: Story = {
  name: "移動transaction / map100枚・先頭3枚固定集合・ACK500ms",
  args: {
    ackDelayMs: 500,
    // 中心座標が表示可能範囲内にあり、最小ズーム時も操作UIに覆われない3枚で、
    // 同一deltaの座標変換を検証する。四隅の補正は専用のedgeストーリーで扱う。
    notes: buildMovePerformanceNotes("map").map((note, index) =>
      index < 3
        ? { ...note, x: 20 + index * 20, y: 80, stackOrder: 101 + index }
        : note,
    ),
    phase: STEP_3_2,
    permissions: getBoardPermissions(STEP_3_2),
    camera: ideaMapStoryCamera(0),
  },
  render: (args) => <TransactionMovePreview args={args} />,
};

// 共有前の本人preview。shared一覧・他者配信はまだ増えず、元付箋はprivateのまま。
export const PrivateSharePreview: Story = {
  ...PrivateGuidanceSharing,
  args: {
    ...PrivateGuidanceSharing.args,
    dragPreview: {
      note: guidanceNotes[0],
      left: 360,
      top: 160,
      width: 200,
      height: 144,
    },
  },
  render: (args) => <RoomBoardCanvasWithLocalRefs {...args} />,
};
