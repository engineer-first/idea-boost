// README の先頭カード「投票シールが集まり、1枚に決まる」。
// 付箋はルームの盤面と同じ NoteCard（中で StickyNote・DotVoteSticker を使う）をそのまま描く。
// 自分が何枚貼ったか・結果か・決定かは logic.ts の view から受け取る（README Runtime が CSS で計算する）。
import { NextIntlClientProvider } from "next-intl";
import { NOTE_WIDTH } from "@/contracts/board";
// features/notes の公開境界はマイ付箋のツールバー（*.module.css）も束ねるため、
// README Runtime では付箋のファイルを直接読む（module.css を束ねられない。PR に記録）。
import type { Note } from "@/features/notes/logic/notes-reducer";
import { NoteCard } from "@/features/notes/molecules/note-card";
import appMessages from "../../../messages/ja/app.json";

type Kind = "subjective" | "objective";

type Sticker = { kind: Kind; x: number; y: number };

type DemoNote = {
  id: string;
  content: string;
  /** 自分が貼るシール。ルームと同じく、投票中に見えるのは自分のシールだけ。 */
  myStickers: Sticker[];
  /** 結果のステップで出る、チーム3人の票の集計（自分の分を含む）。 */
  result: Record<Kind, number>;
};

// 学園祭の模擬店チーム（3人）がアイデアのフェーズで出した3枚。架空の例で、実在のルームのデータではない。
// 持ち票は1人「イチオシ！」1票・「需要ありそう」3票（dotVoteGuidance と同じ）。3人分で 3票と9票。
const NOTES: readonly DemoNote[] = [
  {
    id: "demo-note-a",
    content: "並んでいる間にスマホで注文できるようにする",
    myStickers: [
      { kind: "objective", x: 0.3, y: 0.74 },
      { kind: "subjective", x: 0.62, y: 0.76 },
    ],
    result: { subjective: 2, objective: 4 },
  },
  {
    id: "demo-note-b",
    content: "待ち時間を入口の看板に表示する",
    myStickers: [{ kind: "objective", x: 0.5, y: 0.74 }],
    result: { subjective: 1, objective: 2 },
  },
  {
    id: "demo-note-c",
    content: "並ぶ人向けに、クイズを掲示する",
    myStickers: [{ kind: "objective", x: 0.5, y: 0.74 }],
    result: { subjective: 0, objective: 3 },
  },
];

const NOTE_COLORS = ["yellow", "blue", "green"] as const;

const NOTE_LEFT = 32;
const NOTE_GAP = 40;
const NOTE_TOP = 52;
const CARD_WIDTH = NOTE_LEFT * 2 + NOTE_WIDTH * 3 + NOTE_GAP * 2;
const noop = () => {};

function buildNote(
  demo: DemoNote,
  index: number,
  shown: number,
  isResult: boolean,
): Note {
  const mine = demo.myStickers.slice(0, shown);
  const ownCount = (kind: Kind) =>
    mine.filter((sticker) => sticker.kind === kind).length;
  // ルームの受信者向けの形と同じく、総数は結果のステップでだけ持つ。
  const tally = (kind: Kind) => ({
    ...(isResult ? { count: demo.result[kind] } : {}),
    votedByMe: ownCount(kind) > 0,
    ownCount: ownCount(kind),
  });
  return {
    id: demo.id,
    authorId: `demo-member-${index + 1}`,
    content: demo.content,
    contentRevision: 0,
    visibility: "shared",
    excluded: false,
    color: NOTE_COLORS[index],
    fontSize: 16,
    x: 0,
    y: 0,
    stackOrder: index,
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    dotVotes: {
      subjective: tally("subjective"),
      objective: tally("objective"),
    },
    dotVoteStickers: isResult
      ? []
      : mine.map((sticker, stickerIndex) => ({
          id: `${demo.id}-sticker-${stickerIndex + 1}`,
          kind: sticker.kind,
          x: sticker.x,
          y: sticker.y,
        })),
  };
}

function DemoNoteCard({ index, view }: { index: number; view: number }) {
  const demo = NOTES[index];
  const total = demo.myStickers.length;
  const isResult = view > total;
  const isDecided = view > total + 1;
  return (
    <NoteCard
      note={buildNote(demo, index, Math.min(view, total), isResult)}
      isOwnDrag={false}
      isSelected={false}
      isDecided={isDecided}
      editingDisabled
      canEditNote={false}
      canDeleteNote={false}
      canMoveNote={false}
      onSelect={noop}
      onDragStart={noop}
      onContentChange={noop}
      onDelete={noop}
      vote={{
        phase: 3,
        displayMode: isResult ? "result" : "voting",
        selectedKind: null,
        voteRemaining: { subjective: 0, objective: 0 },
        canVote: false,
        pendingOperations: [],
        onVote: noop,
        onVoteRemove: noop,
      }}
    />
  );
}

export default function Demo({ a, b, c }: { a: number; b: number; c: number }) {
  return (
    <NextIntlClientProvider locale="ja" messages={{ app: appMessages }}>
      <div
        className="bg-background text-foreground"
        style={{
          position: "relative",
          width: CARD_WIDTH,
          height: 236,
          overflow: "hidden",
          // 盤面（use-canvas-camera の gridStyle）と同じ点の格子。
          backgroundImage:
            "radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--foreground) 30%, transparent) 1px, transparent 1.5px)",
          backgroundSize: "24px 24px",
        }}
      >
        {[a, b, c].map((view, index) => (
          <div
            key={NOTES[index].id}
            style={{
              position: "absolute",
              left: NOTE_LEFT + index * (NOTE_WIDTH + NOTE_GAP),
              top: NOTE_TOP,
            }}
          >
            <DemoNoteCard index={index} view={view} />
          </div>
        ))}
      </div>
    </NextIntlClientProvider>
  );
}
