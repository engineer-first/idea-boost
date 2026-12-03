"use client";

// 2026-12-03 のオーナーの画面収録の指摘から作った「案」を見せる story 専用の枠。
// 本番の画面には使わない（案のブランチだけに置き、develop へは入れない）。
// ボードの点の背景・付箋・参加者のアバターを、本物の部品で並べる。

import type { CSSProperties, ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { MemberAvatarId } from "@/contracts/member-avatar";
import type { NoteColor } from "@/contracts/room-protocol";
import { StickyNote } from "@/features/notes";
import { MemberAvatar } from "@/features/room-members";
import { BoardCharacter } from "../molecules/board-character";

export const PROPOSAL_MEMBERS: ReadonlyArray<{
  name: string;
  color: NoteColor;
  avatarId: MemberAvatarId;
}> = [
  { name: "じゅん", color: "yellow", avatarId: "face-01" },
  { name: "さくら", color: "pink", avatarId: "face-02" },
  { name: "ゆうた", color: "green", avatarId: "face-03" },
  { name: "ひかる", color: "blue", avatarId: "face-04" },
];

const NOTE_TEXTS = [
  "朝の準備に時間がかかる",
  "会議の議事録が誰にも読まれない",
  "連絡がチャットとメールに散らばる",
  "新しい人に仕事を教える時間がない",
  "経費の申請が毎月ぎりぎりになる",
  "資料の最新版がどれか分からない",
];

/** 点の背景のボード。中に置いたものは絶対配置で重ねる。 */
export function ProposalBoard({
  height = 800,
  children,
  notes = true,
  label,
}: {
  height?: number;
  children?: ReactNode;
  notes?: boolean;
  label?: string;
}) {
  return (
    <TooltipProvider>
      <div
        className="relative w-full overflow-hidden bg-background text-foreground"
        style={{
          height,
          backgroundImage:
            "radial-gradient(circle, rgb(15 23 42 / 0.28) 1px, transparent 1.2px)",
          backgroundSize: "24px 24px",
        }}
      >
        {notes ? <ProposalNotes /> : null}
        {children}
        {label ? (
          <span className="absolute bottom-3 right-3 rounded-full bg-foreground px-3 py-1 text-xs font-bold text-background">
            {label}
          </span>
        ) : null}
      </div>
    </TooltipProvider>
  );
}

export function ProposalNotes({
  top = 250,
  colorOf = (index: number) => PROPOSAL_MEMBERS[index % 4]?.color ?? "yellow",
  noteStyle,
}: {
  top?: number;
  colorOf?: (index: number) => NoteColor;
  noteStyle?: (index: number) => CSSProperties | undefined;
}) {
  return (
    <>
      {NOTE_TEXTS.map((text, index) => (
        <div
          key={text}
          className="absolute"
          style={{
            left: 180 + (index % 3) * 260 + (index > 2 ? 60 : 0),
            top: top + Math.floor(index / 3) * 190,
          }}
        >
          <StickyNote
            noteId={`proposal-note-${index}`}
            color={colorOf(index)}
            style={noteStyle?.(index)}
          >
            <p className="p-3 text-base leading-relaxed">{text}</p>
          </StickyNote>
        </div>
      ))}
    </>
  );
}

export function ProposalAvatars({ size = 28 }: { size?: number }) {
  return (
    <span className="flex items-center -space-x-1.5">
      {PROPOSAL_MEMBERS.map((member, index) => (
        <MemberAvatar
          key={member.name}
          name={member.name}
          color={member.color}
          avatarId={member.avatarId}
          size={size}
          isMe={index === 0}
        />
      ))}
    </span>
  );
}

/** 「…」のルームメニューの見た目だけの代わり。 */
export function ProposalMenuDots() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-10 w-8 items-center justify-center text-lg font-bold text-muted-foreground"
    >
      …
    </span>
  );
}

/** 左上に置くヒントくん。吹き出しは幅を決めて折り返し、中央の部品に重ねない。 */
export function ProposalCharacter({
  message,
  bubbleWidth = 220,
}: {
  message: string | null;
  bubbleWidth?: number;
}) {
  return (
    <div data-proposal-character="">
      <style>{`[data-proposal-character] [data-testid="board-character-bubble"]{white-space:normal!important;width:${bubbleWidth}px!important;max-width:${bubbleWidth}px!important}`}</style>
      <BoardCharacter message={message} />
    </div>
  );
}
