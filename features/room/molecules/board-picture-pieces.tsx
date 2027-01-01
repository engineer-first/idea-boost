"use client";

// 紹介ページの盤面の絵に置く、盤面の本物の部品（付箋・票・グループの枠・カーソル・ステップの帯）。
// 絵の側が持つのは置き場所と順番だけで、見た目はルームの部品がそのまま決める。見せるだけで操作はできない。
import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";
import type { RoomStepPhase } from "@/contracts/phase";
import type { NoteColor } from "@/contracts/room-protocol";
import { DotVoteSticker } from "@/features/dot-vote";
import { NoteGroupCard, StickyNote } from "@/features/notes";
import { PhaseStepTrail } from "./phase-step-trail";
import { RemoteCursor } from "./remote-cursor";

export type BoardPictureNoteProps = {
  id: string;
  color?: NoteColor;
  /** AI の席が書いた付箋。 */
  aiAuthored?: boolean;
  /** frame: 今決まった付箋（緑の枠） / stamp: 決めた後に見返す付箋（はんこだけ）。 */
  decided?: "frame" | "stamp" | false;
  largeStamp?: boolean;
  /** 投票が終わった後の、イチオシと需要ありそうの票の数。 */
  votes?: { subjective: number; objective: number };
  /** 大きさ（width・height）と文字の大きさは、絵の側が決める。 */
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

export function BoardPictureNote({
  id,
  color,
  aiAuthored,
  decided = false,
  largeStamp = false,
  votes,
  className,
  style,
  children,
}: BoardPictureNoteProps) {
  return (
    <StickyNote
      noteId={id}
      color={color}
      aiAuthored={aiAuthored}
      isDecided={decided !== false}
      decidedLook={decided === "stamp" ? "stamp" : "frame"}
      decisionPresentation={decided === "stamp" ? "reference" : "board"}
      stampSize={largeStamp ? "large" : undefined}
      voteBadge={
        votes ? (
          <span className="absolute right-1 -bottom-4 flex gap-1">
            {(["subjective", "objective"] as const).map((kind) => (
              <DotVoteSticker
                key={kind}
                kind={kind}
                phase={3}
                count={votes[kind]}
                state="result"
                jitterSeed={id}
              />
            ))}
          </span>
        ) : null
      }
      className={className}
      style={style}
    >
      {children}
    </StickyNote>
  );
}

/** 寄せた付箋のまわりに自動で付く枠と名前。置き場所いっぱいに広がる。 */
export function BoardPictureGroup({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const name = useTranslations("app.boardSample")("autoGroups.a");
  return (
    <NoteGroupCard
      group={{ id: "picture-group", name, x: 0, y: 0, width, height, hue: 210 }}
      name={name}
      canGroupNote={false}
      onUpdateName={() => {}}
    />
  );
}

/** 一緒に書いている人のカーソル。置き場所の左上を指す。 */
export function BoardPictureCursor({
  name,
  color,
}: {
  name: string;
  color: NoteColor;
}) {
  return (
    <RemoteCursor
      cursor={{
        userId: name,
        name,
        color,
        x: 0,
        y: 0,
        draggingNoteId: null,
        lastSeenAt: 0,
      }}
      isIdle={false}
    />
  );
}

/** 上の中央の、フェーズとステップの帯。見せるだけなので押せない。 */
export function BoardPictureTrail({ phase }: { phase: RoomStepPhase }) {
  return (
    <div inert>
      <PhaseStepTrail phase={phase} />
    </div>
  );
}
