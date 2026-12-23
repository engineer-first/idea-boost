// 案 2「1 枚の盤面を旅する」。大きな 1 枚の盤面の上を、スクロールでカメラが動く。最後に引いて全体を見せる。
import { useRef, useState } from "react";
import type { RoomStepPhase } from "@/contracts/phase";
import { DotVoteSticker } from "@/features/dot-vote";
import lp from "@/features/landing/molecules/landing.module.css";
import { LandingOutcomesSection } from "@/features/landing/molecules/landing-outcomes-section";
import { NoteGroupCard } from "@/features/notes";
import { PhaseStepTrail } from "@/features/room/molecules/phase-step-trail";
import { RemoteCursor } from "@/features/room/molecules/remote-cursor";
import app from "@/messages/ja/app.json";
import landing from "@/messages/ja/landing.json";
import s from "./b.module.css";
import {
  Cta,
  copy,
  Header,
  Note,
  Page,
  Phrases,
  Tail,
  useOnScroll,
} from "./shared";

type Rect = { x: number; y: number; w: number; h: number };
type Stop = { rect: Rect; phase: RoomStepPhase | null };
const at = (phase: 1 | 2 | 3, step: number) =>
  ({ kind: "step", phase, step }) as RoomStepPhase;

// 盤面の上の区画の左上（板の座標）。題 → 課題 → 問い → アイデアと時計回りに置き、真ん中を締めの言葉に空ける。
const ISSUE = { x: 1520, y: 0 };
const QUESTION = { x: 1520, y: 1370 };
const IDEA = { x: 0, y: 1370 };
const AREA = { w: 1400, h: 800 };
const WORLD = { w: ISSUE.x + AREA.w, h: QUESTION.y + AREA.h };

const STOPS: readonly Stop[] = [
  { rect: { x: 0, y: 0, w: 1580, h: 800 }, phase: null },
  { rect: { ...ISSUE, ...AREA }, phase: at(1, 1) },
  {
    rect: { x: ISSUE.x + 10, y: ISSUE.y + 180, w: 1010, h: 600 },
    phase: at(1, 3),
  },
  { rect: { ...QUESTION, ...AREA }, phase: at(2, 4) },
  { rect: { ...IDEA, ...AREA }, phase: at(3, 1) },
  { rect: { ...IDEA, ...AREA }, phase: at(3, 4) },
  {
    rect: { x: IDEA.x + 40, y: IDEA.y + 30, w: 1200, h: 720 },
    phase: at(3, 5),
  },
  { rect: { x: -40, y: -40, w: WORLD.w + 80, h: WORLD.h + 80 }, phase: null },
];
const LAST = STOPS.length - 1;
/** 1 つの止まり場所につき、画面何枚ぶんスクロールするか。 */
const PACE = 0.95;

const art = copy.flowStory.art;
const scenes = copy.flowStory.scenes;
const join = (parts: readonly string[]) => parts.join("");
const ISSUES = [
  { text: join(art.issues[0]), x: 70, y: 300 },
  { text: copy.flow.issue, x: 760, y: 560, to: { x: 360, y: 300 } },
  { text: join(art.issues[1]), x: 700, y: 270 },
  { text: join(art.issues[2]), x: 1080, y: 390 },
] as const;
// 問いを、語の切れ目で 3 行にする（文は今の LP のまま）。
const [ask, work, well, stopIt] = copy.flow.question;
const QUESTION_LINES = [ask, work + well, stopIt];
const NOTE = { w: 250, h: 170 };
const IDEAS = art.ideas.map((parts, index) => ({
  text: join(parts),
  x: 100 + (index % 3) * 420,
  y: 290 + Math.floor(index / 3) * 250,
}));
const CHOSEN = 2;
const AI_IDEA = 4;
const VOTES: Record<number, readonly [number, number, number?]> = {
  0: [0, 1],
  2: [2, 1],
  4: [1, 0],
};
const cursorOf = (index: number, x: number, y: number) => ({
  userId: `b-${index}`,
  name: landing.landingMembers[index].name,
  color: (["yellow", "blue", "pink"] as const)[index],
  x,
  y,
  draggingNoteId: null,
  lastSeenAt: 0,
});

/** 止まり場所の前後で止まり、間だけ動く。 */
function eased(progress: number) {
  const base = Math.min(LAST, Math.max(0, Math.floor(progress)));
  const part = Math.min(1, Math.max(0, (progress - base - 0.22) / 0.56));
  return { base, ratio: part * part * (3 - 2 * part) };
}

export function VariantB() {
  const pageRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(0);

  useOnScroll(pageRef, (scroller) => {
    const view = viewRef.current;
    const world = worldRef.current;
    if (!view || !world) return;
    const { clientWidth: vw, clientHeight: vh } = view;
    const progress = Math.min(LAST, scroller.scrollTop / (vh * PACE));
    const { base, ratio } = eased(progress);
    const camera = (rect: Rect) => {
      const top = 76;
      const zoom = Math.min((vw - 32) / rect.w, (vh - top - 20) / rect.h);
      return {
        zoom,
        cx: rect.x + rect.w / 2,
        cy: rect.y + rect.h / 2 - (top - 20) / 2 / zoom,
      };
    };
    const from = camera(STOPS[base].rect);
    const to = camera(STOPS[Math.min(LAST, base + 1)].rect);
    // 倍率は比で、真ん中はその倍率に合わせて動かし、途中で流れて見えないようにする。
    const zoom = from.zoom * (to.zoom / from.zoom) ** ratio;
    const cx = from.cx + (to.cx - from.cx) * ratio;
    const cy = from.cy + (to.cy - from.cy) * ratio;
    const x = vw / 2 - cx * zoom;
    const y = vh / 2 - cy * zoom;
    world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    // 点の地も盤面と一緒に動かす。
    const cell = 32 * zoom * (zoom < 0.6 ? 2 : 1);
    view.style.backgroundSize = `${cell}px ${cell}px`;
    view.style.backgroundPosition = `${x}px ${y}px`;
    setStop(Math.round(progress));
  });

  const goTo = (index: number) => {
    const view = viewRef.current;
    if (view)
      pageRef.current?.scrollTo({
        top: index * view.clientHeight * PACE,
        behavior: "smooth",
      });
  };
  const phase = STOPS[stop].phase;
  const voting = stop === 5;
  const decided = stop >= 6;

  return (
    <Page pageRef={pageRef}>
      <div ref={trackRef} style={{ height: `${(LAST * PACE + 1) * 100}dvh` }}>
        <section
          ref={viewRef}
          className={s.view}
          data-stop={stop}
          aria-labelledby="b-heading"
        >
          <Header />
          <div
            className={s.trail}
            data-shown={phase ? "" : undefined}
            inert={!phase}
          >
            <PhaseStepTrail
              phase={phase ?? at(stop === 0 ? 1 : 3, stop === 0 ? 1 : 5)}
            />
          </div>
          <div
            ref={worldRef}
            className={s.world}
            style={{ width: WORLD.w, height: WORLD.h }}
          >
            <svg
              aria-hidden="true"
              className={s.lines}
              viewBox={`0 0 ${WORLD.w} ${WORLD.h}`}
            >
              <path d={`M 1340 640 C 1420 640 1420 420 ${ISSUE.x - 14} 420`} />
              <path d={`M 2220 ${AREA.h + 14} V ${QUESTION.y - 14}`} />
              <path d={`M ${QUESTION.x - 14} 1780 H ${AREA.w + 14}`} />
            </svg>

            <div className={s.hero}>
              <h1 id="b-heading" className={s.h1}>
                {copy.heading[0]}
                <br />
                <span className={`${lp.marker} ${lp.heroMarker}`}>
                  {copy.heading[1]}
                </span>
              </h1>
              <p className={s.slogan}>{copy.subheading.join("")}</p>
              <Cta className={s.heroCta} />
              <div aria-hidden="true" className={s.heroNotes}>
                <Note
                  id="b-h1"
                  color="yellow"
                  text={join(art.issues[2])}
                  width={270}
                  height={190}
                  size={28}
                  className={s.h0}
                />
                <Note
                  id="b-h2"
                  color="pink"
                  text={join(copy.flow.question)}
                  width={300}
                  height={220}
                  size={28}
                  className={s.hq}
                />
                <Note
                  id="b-h3"
                  color="cyan"
                  text={join(art.ideas[CHOSEN])}
                  width={330}
                  height={230}
                  size={36}
                  isDecided
                  decidedLook="stamp"
                  decisionPresentation="reference"
                  stampSize="large"
                  className={s.hi}
                />
              </div>
            </div>

            <div
              className={s.area}
              data-area="issue"
              style={{ left: ISSUE.x, top: ISSUE.y }}
            >
              <div className={s.swap} data-in={stop !== 2 || undefined}>
                <h2 className={s.h2}>{scenes[0].title}</h2>
                <p className={s.line}>{scenes[0].line}</p>
              </div>
              {stop >= 2 ? (
                <NoteGroupCard
                  group={{
                    id: "b-group",
                    name: app.boardSample.autoGroups.a,
                    x: 52,
                    y: 282,
                    width: 576,
                    height: 206,
                    hue: 210,
                  }}
                  name={app.boardSample.autoGroups.a}
                  canGroupNote={false}
                  onUpdateName={() => {}}
                />
              ) : null}
              {ISSUES.map((note, index) => {
                const { x, y } = "to" in note && stop >= 2 ? note.to : note;
                return (
                  <div
                    key={note.text}
                    className={s.placed}
                    data-in={stop >= 1 || undefined}
                    style={{
                      translate: `${x}px ${y}px`,
                      transitionDelay: stop === 1 ? `${index * 130}ms` : "0ms",
                    }}
                  >
                    <Note
                      id={`b-i${index}`}
                      color="yellow"
                      text={note.text}
                      width={NOTE.w}
                      height={NOTE.h}
                      size={24}
                    />
                  </div>
                );
              })}
              <p
                className={s.aside}
                data-in={stop >= 2 || undefined}
                style={{ left: 56, top: 530 }}
              >
                <Phrases of={copy.grouping.heading} />
              </p>
              <RemoteCursor
                cursor={cursorOf(0, stop === 2 ? 600 : 660, 250)}
                isIdle={false}
                className={s.cursor}
              />
              <RemoteCursor
                cursor={cursorOf(
                  1,
                  stop >= 2 ? 380 : 645,
                  stop >= 2 ? 290 : 465,
                )}
                isIdle={false}
                className={s.cursor}
              />
            </div>

            <div
              className={s.area}
              data-area="question"
              style={{ left: QUESTION.x, top: QUESTION.y }}
            >
              <h2 className={s.h2}>{scenes[1].title}</h2>
              <p className={s.line}>{scenes[1].line}</p>
              <div
                className={s.placed}
                data-in=""
                style={{ translate: "80px 400px" }}
              >
                <Note
                  id="b-qi"
                  color="yellow"
                  text={join(art.issues[2])}
                  width={270}
                  height={190}
                  size={27}
                  isDecided
                  decidedLook="stamp"
                  decisionPresentation="reference"
                />
              </div>
              <svg aria-hidden="true" className={s.arrow} viewBox="0 0 120 60">
                <path d="M4 30 H108 M84 8 L108 30 L84 52" />
              </svg>
              <div
                className={s.placed}
                data-in={stop >= 3 || undefined}
                style={{ translate: "560px 320px" }}
              >
                <Note
                  id="b-q"
                  color="pink"
                  text={<Phrases of={QUESTION_LINES} />}
                  width={640}
                  height={340}
                  size={56}
                />
              </div>
            </div>

            <div
              className={s.area}
              data-area="idea"
              style={{ left: IDEA.x, top: IDEA.y }}
            >
              {[2, 3, 4].map((scene) => (
                <div
                  key={scene}
                  className={s.swap}
                  data-in={
                    (scene === 2
                      ? stop <= 4
                      : scene === 3
                        ? voting
                        : decided) || undefined
                  }
                >
                  <h2 className={s.h2}>{scenes[scene].title}</h2>
                  <p className={s.line}>{scenes[scene].line}</p>
                </div>
              ))}
              {IDEAS.map((idea, index) => {
                const votes = VOTES[index];
                const chosen = index === CHOSEN && decided;
                return (
                  <div
                    key={idea.text}
                    className={s.placed}
                    data-in={stop >= 4 || undefined}
                    data-dim={(decided && !chosen) || undefined}
                    data-big={chosen || undefined}
                    style={{
                      translate: chosen
                        ? "540px 330px"
                        : `${idea.x}px ${idea.y}px`,
                      transitionDelay: stop === 4 ? `${index * 110}ms` : "0ms",
                    }}
                  >
                    <Note
                      id={`b-d${index}`}
                      color="cyan"
                      aiAuthored={index === AI_IDEA}
                      text={idea.text}
                      width={310}
                      height={190}
                      size={32}
                      isDecided={chosen}
                      voteBadge={
                        votes && stop >= 5 ? (
                          <span className={s.votes}>
                            {votes[0] ? (
                              <DotVoteSticker
                                kind="subjective"
                                phase={3}
                                count={votes[0]}
                                state="result"
                                jitterSeed={`b${index}`}
                              />
                            ) : null}
                            {votes[1] ? (
                              <DotVoteSticker
                                kind="objective"
                                phase={3}
                                count={votes[1]}
                                state="result"
                                jitterSeed={`b${index}`}
                              />
                            ) : null}
                          </span>
                        ) : null
                      }
                    />
                  </div>
                );
              })}
            </div>

            <div className={s.closing} data-in={stop === LAST || undefined}>
              <p>
                <Phrases of={copy.closing} />
              </p>
              <Cta />
            </div>
          </div>
          {/* 目次。区画の色の点で、今いる所と残りを見せる。 */}
          <nav className={s.dots} aria-label={copy.stepsHeading.join("")}>
            {STOPS.map((item, index) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: 止まり場所は順番が鍵。
                key={index}
                type="button"
                aria-label={`${index + 1}/${STOPS.length}`}
                aria-current={index === stop ? "step" : undefined}
                data-phase={
                  item.phase && "phase" in item.phase
                    ? item.phase.phase
                    : undefined
                }
                onClick={() => goTo(index)}
              />
            ))}
          </nav>
        </section>
      </div>
      <LandingOutcomesSection locale="ja" />
      <Tail folds={["motto", "grouping", "why", "background"]} tone="board" />
    </Page>
  );
}
