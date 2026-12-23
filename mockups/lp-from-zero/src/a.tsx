// 案 1「自分の手で 1 周」。1 画面目がそのままルームの盤面で、訪れた人が書く・寄せる・票を入れる・決めるを手でやる。
import { useEffect, useMemo, useRef, useState } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import { calculateRenderGroups } from "@/contracts/grouping";
import type { NoteColor, ProtocolNote } from "@/contracts/room-protocol";
import type { SharingReactionKind } from "@/contracts/sharing-reactions";
import { DotVoteSticker } from "@/features/dot-vote";
import lp from "@/features/landing/molecules/landing.module.css";
import { LandingOutcomesSection } from "@/features/landing/molecules/landing-outcomes-section";
import { NoteGroupCard, StickyNote } from "@/features/notes";
import {
  addSharingReaction,
  SHARING_REACTION_LAYOUTS,
  type SharingReactionItem,
} from "@/features/room/logic/sharing-reaction-crowd";
import { NextStepButton } from "@/features/room/molecules/next-step-button";
import { PhaseStepTrail } from "@/features/room/molecules/phase-step-trail";
import { SharingReactionDisplay } from "@/features/room/molecules/sharing-reaction-display";
import app from "@/messages/ja/app.json";
import s from "./a.module.css";
import {
  Cta,
  copy,
  Header,
  New,
  Page,
  Phrases,
  prompt,
  Tail,
  useSize,
} from "./shared";

const STAGE = { width: 960, height: 440 };
const FONT = 18;
const samples = app.boardSample.notes[1];
const ideas = app.boardSample.notes[3];
const todo = app.boardAdvanceNotice.todo;

type Placed = {
  id: string;
  text: string;
  color: NoteColor;
  x: number;
  y: number;
};
const OTHERS: readonly Placed[] = [
  { id: "n0", text: samples[0], color: "blue", x: 10, y: 44 },
  { id: "n1", text: samples[1], color: "pink", x: 380, y: 36 },
  { id: "n2", text: samples[2], color: "blue", x: 750, y: 48 },
  { id: "n3", text: samples[3], color: "pink", x: 744, y: 272 },
  { id: "n4", text: samples[4], color: "blue", x: 16, y: 278 },
];
const MINE_AT = { x: 380, y: 270 };
// 決定で見える全員の票。自分の票はここに足す。
const RESULTS: Record<string, number> = { n0: 2, n2: 1, n3: 1 };
const CHEERS: readonly SharingReactionKind[] = [
  "like",
  "clap",
  "insight",
  "surprised",
  "like",
];

type Step = 1 | 2 | 3 | 4 | 5;

function protocolNote(note: Placed, index: number): ProtocolNote {
  const none = { votedByMe: false, ownCount: 0 };
  return {
    id: note.id,
    authorId: note.id,
    content: note.text,
    contentRevision: 0,
    visibility: "shared",
    color: note.color,
    fontSize: FONT,
    x: note.x,
    y: note.y,
    excluded: false,
    stackOrder: index,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    dotVotes: { subjective: none, objective: none },
    dotVoteStickers: [],
  };
}

export function VariantA() {
  const [step, setStep] = useState<Step>(1);
  const [draft, setDraft] = useState("");
  const [notes, setNotes] = useState<Placed[]>([]);
  const [voted, setVoted] = useState<string | null>(null);
  const [decided, setDecided] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    id: string;
    dx: number;
    dy: number;
  } | null>(null);
  // 最後に動かした付箋を、いちばん上に置く。
  const [top, setTop] = useState<string | null>(null);
  const [gliding, setGliding] = useState(false);
  const [reactions, setReactions] = useState<SharingReactionItem[]>([]);
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const area = useSize(areaRef, step > 1);
  const scale =
    Math.min(area.width / STAGE.width, area.height / STAGE.height, 1.4) || 1;
  const groups = useMemo(() => {
    if (step < 3) return [];
    return calculateRenderGroups(notes.map(protocolNote), []).filter(
      (group) => group.width > NOTE_WIDTH + 40,
    );
  }, [notes, step]);

  function put() {
    const text = draft.trim() || copy.flow.issue;
    setNotes([{ id: "mine", text, color: "yellow", ...MINE_AT }, ...OTHERS]);
    setStep(2);
  }

  // 共有：みんなの付箋が並び、名前の出ないリアクションが浮かぶ。少し見せてから整理へ進む。
  useEffect(() => {
    if (step !== 2) return;
    const timers = CHEERS.map((kind, index) =>
      setTimeout(
        () => {
          setReactions((before) =>
            addSharingReaction(
              before,
              {
                type: "reaction:received",
                id: `a-${index}-${Date.now()}`,
                kind,
                phaseRevision: 0,
              },
              Date.now(),
              SHARING_REACTION_LAYOUTS.wide,
            ),
          );
        },
        700 + index * 380,
      ),
    );
    timers.push(
      setTimeout(() => setStep(3), 4600),
      setTimeout(() => setReactions([]), 5600),
    );
    return () => timers.forEach(clearTimeout);
  }, [step]);

  // 触らずに見ている人には、1 枚を寄せて見せる。
  useEffect(() => {
    if (step !== 3) return;
    touched.current = false;
    const timer = setTimeout(() => {
      if (touched.current) return;
      setGliding(true);
      setNotes((before) =>
        before.map((note) =>
          note.id === "n1" ? { ...note, x: 240, y: 44 } : note,
        ),
      );
    }, 4200);
    return () => clearTimeout(timer);
  }, [step]);

  function next() {
    if (step === 1) put();
    else if (step < 5) setStep((step + 1) as Step);
    else if (!decided) setDecided(voted ?? "n0");
  }
  function press(id: string) {
    if (step === 4) setVoted((before) => (before === id ? null : id));
    if (step === 5) setDecided(id);
  }
  function restart() {
    setStep(1);
    setNotes([]);
    setVoted(null);
    setDecided(null);
    setGliding(false);
  }

  const heading: Record<
    2 | 3 | 4 | 5,
    { title: readonly string[]; sub: string }
  > = {
    2: {
      title: [copy.motto.items[1].title],
      sub: copy.motto.items[1].prevents,
    },
    3: { title: copy.grouping.heading, sub: todo["1-2"] },
    4: { title: [copy.motto.items[2].title], sub: todo["1-3"] },
    5: { title: [copy.why.items[2].title], sub: todo["1-4"] },
  };
  const ready =
    (step === 3 && groups.length > 0) || (step === 4 && voted !== null);

  return (
    <Page>
      <section
        className={s.board}
        data-step={step}
        data-done={decided ? "" : undefined}
        aria-labelledby="a-heading"
      >
        <Header />
        <div className={s.trail}>
          <PhaseStepTrail phase={{ kind: "step", phase: 1, step }} />
          {step > 1 && !decided ? (
            <NextStepButton
              disabled={step === 2}
              emphasized={ready}
              appearance="arrow"
              onPress={next}
            />
          ) : null}
        </div>

        {step === 1 ? (
          <div className={s.first}>
            {/* 左に困りごと、右に決まった 1 枚。間の付箋に書くと始まる。 */}
            <div aria-hidden="true" className={s.flank} data-side="left">
              <StickyNote
                noteId="a-l1"
                color="blue"
                width={210}
                height={140}
                className={s.note}
              >
                {samples[0]}
              </StickyNote>
              <StickyNote
                noteId="a-l2"
                color="pink"
                width={210}
                height={140}
                className={s.note}
              >
                {samples[2]}
              </StickyNote>
            </div>
            <div className={s.center}>
              <h1 id="a-heading" className={s.h1}>
                {copy.heading[0]}
                <br />
                <span className={`${lp.marker} ${lp.heroMarker}`}>
                  {copy.heading[1]}
                </span>
              </h1>
              <p className={s.sub}>{copy.subheading.join("")}</p>
              <form
                className={s.write}
                onSubmit={(event) => {
                  event.preventDefault();
                  put();
                }}
              >
                <textarea
                  value={draft}
                  rows={2}
                  maxLength={40}
                  placeholder={prompt}
                  aria-label={prompt}
                  onChange={(event) =>
                    setDraft(event.target.value.replace(/\n/g, ""))
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing)
                      return;
                    event.preventDefault();
                    put();
                  }}
                />
                <button type="submit" className={s.put}>
                  <New>盤面に貼る</New>
                </button>
              </form>
            </div>
            <div aria-hidden="true" className={s.flank} data-side="right">
              <StickyNote
                noteId="a-r1"
                color="cyan"
                isDecided
                decidedLook="stamp"
                decisionPresentation="reference"
                stampSize="large"
                width={250}
                height={180}
                className={s.note}
              >
                {ideas[0]}
              </StickyNote>
            </div>
          </div>
        ) : (
          <div className={s.play}>
            <div className={s.guide} aria-live="polite">
              {decided ? (
                <>
                  <p className={s.title}>
                    <Phrases of={copy.closing} />
                  </p>
                  <div className={s.after}>
                    <Cta />
                    <button type="button" className={s.again} onClick={restart}>
                      <New>もう一度</New>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className={s.title} key={step}>
                    <Phrases of={heading[step].title} />
                  </p>
                  <p className={s.todo}>
                    {step === 2 ? (
                      heading[step].sub
                    ) : (
                      <New>{heading[step].sub}</New>
                    )}
                  </p>
                </>
              )}
            </div>
            <div ref={areaRef} className={s.area}>
              <div
                className={s.stage}
                style={{
                  width: STAGE.width,
                  height: STAGE.height,
                  transform: `translate(-50%, 0) scale(${scale})`,
                }}
              >
                {step >= 3
                  ? groups.map((group, index) => (
                      <NoteGroupCard
                        key={group.id}
                        group={group}
                        name={
                          index === 0
                            ? app.boardSample.autoGroups.a
                            : app.boardSample.autoGroups.b
                        }
                        canGroupNote={false}
                        onUpdateName={() => {}}
                      />
                    ))
                  : null}
                {notes.map((note, index) => {
                  const others = RESULTS[note.id] ?? 0;
                  const count =
                    step === 5
                      ? others + (voted === note.id ? 1 : 0)
                      : voted === note.id
                        ? 1
                        : 0;
                  const canPress = step === 4 || (step === 5 && !decided);
                  return (
                    <div
                      key={note.id}
                      className={s.placed}
                      data-gliding={(gliding && note.id === "n1") || undefined}
                      data-top={top === note.id || undefined}
                      data-lifted={drag?.id === note.id || undefined}
                      data-dim={(decided && decided !== note.id) || undefined}
                      data-chosen={decided === note.id || undefined}
                      data-can={
                        step === 3 ? "drag" : canPress ? "press" : undefined
                      }
                      style={{
                        translate: `${note.x}px ${note.y}px`,
                        animationDelay: `${note.id === "mine" ? 0 : 200 + index * 110}ms`,
                      }}
                      onPointerDown={(event) => {
                        if (step !== 3) return;
                        touched.current = true;
                        setGliding(false);
                        setTop(note.id);
                        event.currentTarget.setPointerCapture(event.pointerId);
                        setDrag({
                          id: note.id,
                          dx: event.clientX / scale - note.x,
                          dy: event.clientY / scale - note.y,
                        });
                      }}
                      onPointerMove={(event) => {
                        if (drag?.id !== note.id) return;
                        const x = Math.min(
                          STAGE.width - NOTE_WIDTH,
                          Math.max(0, event.clientX / scale - drag.dx),
                        );
                        const y = Math.min(
                          STAGE.height - 120,
                          Math.max(-10, event.clientY / scale - drag.dy),
                        );
                        setNotes((before) =>
                          before.map((item) =>
                            item.id === note.id ? { ...item, x, y } : item,
                          ),
                        );
                      }}
                      onPointerUp={() => setDrag(null)}
                      onPointerCancel={() => setDrag(null)}
                    >
                      <StickyNote
                        noteId={note.id}
                        color={note.color}
                        width={NOTE_WIDTH}
                        height={getNoteHeight(note.text, FONT)}
                        isLifted={drag?.id === note.id}
                        isDecided={decided === note.id}
                        decideHint={null}
                        className={s.note}
                        voteBadge={
                          count > 0 ? (
                            <span className={s.votes}>
                              <DotVoteSticker
                                kind="subjective"
                                phase={1}
                                count={count}
                                state={step === 5 ? "result" : "confirmed"}
                                jitterSeed={note.id}
                              />
                            </span>
                          ) : null
                        }
                      >
                        {note.text}
                      </StickyNote>
                      {canPress ? (
                        <button
                          type="button"
                          className={s.hit}
                          aria-label={note.text}
                          onClick={() => press(note.id)}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <div ref={setFrame} className={s.reactions}>
                <SharingReactionDisplay
                  container={frame}
                  reactions={reactions}
                />
              </div>
            </div>
          </div>
        )}
      </section>
      <LandingOutcomesSection locale="ja" />
      <Tail folds={["why", "motto", "grouping", "background"]} tone="board" />
    </Page>
  );
}
