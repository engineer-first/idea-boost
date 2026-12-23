// 案 3「決まった 1 枚から、さかのぼる」。いちばん先に結果を大きく見せ、5 → 1 と逆にたどって、最後に自分の番が来る。
import { useRef } from "react";
import { DotVoteSticker } from "@/features/dot-vote";
import lp from "@/features/landing/molecules/landing.module.css";
import { LandingIssueStart } from "@/features/landing/molecules/landing-issue-start";
import { LandingOutcomesSection } from "@/features/landing/molecules/landing-outcomes-section";
import s from "./c.module.css";
import {
  Cta,
  copy,
  entry,
  Header,
  Note,
  Page,
  Phrases,
  Tail,
  useOnScroll,
} from "./shared";

const art = copy.flowStory.art;
const scenes = copy.flowStory.scenes;
const join = (parts: readonly string[]) => parts.join("");
// 問いを、語の切れ目で 3 行にする（文は今の LP のまま）。
const [ask, work, well, stopIt] = copy.flow.question;
const QUESTION_LINES = [ask, work + well, stopIt];
const CHOSEN = 2;
const AI_IDEA = 4;
// 真ん中の 1 枚のまわりに開く場所（真ん中からの px）と傾き。
const AROUND = [
  { x: -470, y: -110, r: -5 },
  { x: 470, y: -120, r: 4 },
  { x: -500, y: 130, r: 3 },
  { x: 490, y: 130, r: -4 },
  { x: -10, y: 262, r: 2 },
] as const;
const VOTES: Record<number, readonly [number, number]> = {
  0: [0, 1],
  4: [1, 0],
};
const OTHER_IDEAS = art.ideas
  .map((parts, index) => ({ parts, index }))
  .filter(({ index }) => index !== CHOSEN);

function Head({ scene }: { scene: number }) {
  return (
    <div className={s.head}>
      <span className={s.number}>{scene + 1}</span>
      <h2>{scenes[scene].title}</h2>
      <p>{scenes[scene].line}</p>
    </div>
  );
}

export function VariantC() {
  const pageRef = useRef<HTMLElement>(null);
  // 節ごとに、画面の真ん中へ来るまでの進み（0〜1）を渡す。付箋はそれに合わせて 1 枚から開く。
  useOnScroll(pageRef, (scroller) => {
    const height = scroller.clientHeight;
    for (const section of scroller.querySelectorAll<HTMLElement>(
      "[data-chain]",
    )) {
      const rect = section.getBoundingClientRect();
      const open = Math.min(
        1,
        Math.max(0, (height * 0.95 - rect.top) / (height * 0.7)),
      );
      section.style.setProperty("--open", String(1 - (1 - open) ** 3));
      section.toggleAttribute("data-arrived", open > 0.8);
    }
  });
  return (
    <Page pageRef={pageRef}>
      <section className={`${s.section} ${s.hero}`} aria-labelledby="c-heading">
        <Header tone="paper" />
        <div className={s.heroHead}>
          <h1 id="c-heading">{copy.heading.join("")}</h1>
          <p>{copy.subheading.join("")}</p>
        </div>
        <div className={s.result}>
          <Note
            id="c-result"
            color="cyan"
            text={<Phrases of={art.ideas[CHOSEN]} />}
            width={380}
            height={200}
            size={42}
            isDecided
            decidedLook="stamp"
            decisionPresentation="reference"
            stampSize="large"
            className={s.giant}
          />
        </div>
        <Cta className={s.heroCta} />
        <i className={s.tie} aria-hidden="true" />
      </section>

      <section data-chain="" className={s.section} data-tone="vote">
        <Head scene={3} />
        <div className={s.cluster}>
          {OTHER_IDEAS.map(({ parts, index }, place) => (
            <div
              key={index}
              className={s.around}
              style={
                {
                  "--x": AROUND[place].x,
                  "--y": AROUND[place].y,
                  "--r": `${AROUND[place].r}deg`,
                } as React.CSSProperties
              }
            >
              <Note
                id={`c-v${index}`}
                color="cyan"
                aiAuthored={index === AI_IDEA}
                text={join(parts)}
                width={280}
                height={150}
                size={26}
                voteBadge={
                  VOTES[index] ? (
                    <span className={s.votes}>
                      {VOTES[index][0] ? (
                        <DotVoteSticker
                          kind="subjective"
                          phase={3}
                          count={VOTES[index][0]}
                          state="result"
                          jitterSeed={`c${index}`}
                        />
                      ) : null}
                      {VOTES[index][1] ? (
                        <DotVoteSticker
                          kind="objective"
                          phase={3}
                          count={VOTES[index][1]}
                          state="result"
                          jitterSeed={`c${index}`}
                        />
                      ) : null}
                    </span>
                  ) : null
                }
              />
            </div>
          ))}
          <div className={s.main}>
            <Note
              id="c-v-main"
              color="cyan"
              text={<Phrases of={art.ideas[CHOSEN]} />}
              width={440}
              height={240}
              size={50}
              voteBadge={
                <span className={s.votes} data-large="">
                  <DotVoteSticker
                    kind="subjective"
                    phase={3}
                    count={2}
                    state="result"
                    jitterSeed="c-main"
                  />
                  <DotVoteSticker
                    kind="objective"
                    phase={3}
                    count={1}
                    state="result"
                    jitterSeed="c-main"
                  />
                </span>
              }
            />
          </div>
        </div>
        <i className={s.tie} aria-hidden="true" />
      </section>

      <section data-chain="" className={s.section} data-tone="idea">
        <Head scene={2} />
        <div className={s.cluster} data-fan="">
          {art.ideas.map((parts, index) => (
            <div
              key={join(parts)}
              className={s.fan}
              style={
                {
                  "--x": (index - 2.5) * 222,
                  "--r": `${(index - 2.5) * 3.4}deg`,
                  "--lift": Math.abs(index - 2.5) * 16,
                } as React.CSSProperties
              }
            >
              <Note
                id={`c-f${index}`}
                color="cyan"
                aiAuthored={index === AI_IDEA}
                text={<Phrases of={parts} />}
                width={212}
                height={220}
                size={28}
              />
            </div>
          ))}
        </div>
        <i className={s.tie} aria-hidden="true" />
      </section>

      <section data-chain="" className={s.section} data-tone="question">
        <Head scene={1} />
        <div className={s.single}>
          <Note
            id="c-q"
            color="pink"
            text={<Phrases of={QUESTION_LINES} />}
            width={820}
            height={370}
            size={70}
            className={s.giant}
          />
        </div>
        <i className={s.tie} aria-hidden="true" />
      </section>

      <section data-chain="" className={s.section} data-tone="issue">
        <Head scene={0} />
        <div className={s.cluster}>
          {[join(art.issues[0]), join(art.issues[1]), copy.flow.issue].map(
            (text, place) => (
              <div
                key={text}
                className={s.around}
                style={
                  {
                    "--x": [-480, 480, -470][place],
                    "--y": [-90, 40, 140][place],
                    "--r": `${[-4, 5, 3][place]}deg`,
                  } as React.CSSProperties
                }
              >
                <Note
                  id={`c-i${place}`}
                  color="yellow"
                  text={text}
                  width={280}
                  height={160}
                  size={26}
                />
              </div>
            ),
          )}
          <div className={s.main}>
            <Note
              id="c-i-main"
              color="yellow"
              text={<Phrases of={art.issues[2]} />}
              width={460}
              height={290}
              size={50}
            />
          </div>
        </div>
        <i className={s.tie} aria-hidden="true" />
      </section>

      <section data-chain="" className={`${s.section} ${s.yours}`}>
        <p className={s.closing}>
          <Phrases of={copy.closing} />
        </p>
        <div className={s.start}>
          <LandingIssueStart entry={entry} locale="ja" navigate={() => {}} />
        </div>
      </section>
      <LandingOutcomesSection locale="ja" />
      <Tail folds={["motto", "grouping", "why", "background"]} />
      {/* 見出しの印の色だけ、今の LP の物を使う */}
      <span hidden className={lp.marker} />
    </Page>
  );
}
