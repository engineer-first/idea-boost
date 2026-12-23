// 案 4「まんなかだけ見ればいい」。題・盤面・始めるボタンの場所を動かさず、中身と地の色だけが替わる。
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { LandingDemo } from "@/features/landing/molecules/landing-demo";
import type { LandingDemoKind } from "@/features/landing/molecules/landing-demos";
import { LandingRoomMessages } from "@/features/landing/molecules/landing-room-messages";
import { RoomStartChoiceProvider } from "@/features/room/molecules/room-start-choice-provider";
import { RoomStartSample } from "@/features/room/molecules/room-start-sample";
import s from "./d.module.css";
import { Cta, copy, Header, Page, Phrases, Tail, useOnScroll } from "./shared";

type Scene = {
  kind: LandingDemoKind | "home";
  title: readonly string[];
  sub: string;
  ground: string;
  ink?: "paper";
};
const { motto, why, grouping } = copy;
const SCENES: readonly Scene[] = [
  {
    kind: "home",
    title: copy.heading,
    sub: copy.subheading.join(""),
    ground: "var(--ib-color-canvas)",
  },
  {
    kind: "question",
    title: [why.items[0].title],
    sub: why.items[0].prevents,
    ground: "#ffdf43",
  },
  {
    kind: "write",
    title: [motto.items[0].title],
    sub: motto.items[0].prevents,
    ground: "#ae92ff",
  },
  {
    kind: "deadline",
    title: [why.items[1].title],
    sub: why.items[1].prevents,
    ground: "#ff8a6b",
  },
  {
    kind: "react",
    title: [motto.items[1].title],
    sub: motto.items[1].prevents,
    ground: "#8fd3f4",
  },
  {
    kind: "group",
    title: grouping.heading,
    sub: grouping.here.steps[0],
    ground: "#133acb",
    ink: "paper",
  },
  {
    kind: "vote",
    title: [motto.items[2].title],
    sub: motto.items[2].prevents,
    ground: "#fdc8ce",
  },
  {
    kind: "decide",
    title: [why.items[2].title],
    sub: why.items[2].prevents,
    ground: "#b9e27c",
  },
];

export function VariantD() {
  const pageRef = useRef<HTMLElement>(null);
  const [scene, setScene] = useState(0);
  const [grounds, setGrounds] = useState({
    from: SCENES[0].ground,
    to: SCENES[0].ground,
  });
  useOnScroll(pageRef, (scroller) =>
    setScene(
      Math.min(
        SCENES.length - 1,
        Math.round(scroller.scrollTop / scroller.clientHeight),
      ),
    ),
  );
  useEffect(() => {
    setGrounds((before) =>
      before.to === SCENES[scene].ground
        ? before
        : { from: before.to, to: SCENES[scene].ground },
    );
  }, [scene]);
  const goTo = (index: number) => {
    const page = pageRef.current;
    page?.scrollTo({ top: index * page.clientHeight, behavior: "smooth" });
  };
  // 矢印キーでも送れる。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, textarea")
      )
        return;
      const step =
        event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      const page = pageRef.current;
      if (step && page)
        page.scrollTo({
          top:
            (Math.round(page.scrollTop / page.clientHeight) + step) *
            page.clientHeight,
          behavior: "smooth",
        });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const current = SCENES[scene];
  return (
    <Page pageRef={pageRef} className={s.page}>
      <div className={s.track} style={{ height: `${SCENES.length * 100}dvh` }}>
        <section
          className={s.stage}
          data-ink={current.ink}
          style={
            { "--from": grounds.from, "--to": grounds.to } as CSSProperties
          }
          aria-labelledby="d-heading"
        >
          {/* 次の場面の色は、見ている真ん中から広がる */}
          <i
            key={grounds.to}
            aria-hidden="true"
            className={s.flood}
            data-board={scene === 0 || undefined}
          />
          <Header tone={current.ink === "paper" ? "paper" : "ink"} />
          <div className={s.titles}>
            {SCENES.map((item, index) => {
              const Heading = index === 0 ? "h1" : "h2";
              return (
                <div
                  key={item.kind}
                  className={s.title}
                  data-place={
                    index < scene ? "before" : index === scene ? "now" : "after"
                  }
                >
                  <Heading id={index === 0 ? "d-heading" : undefined}>
                    <Phrases of={item.title} />
                  </Heading>
                  <p>{item.sub}</p>
                </div>
              );
            })}
          </div>
          <div className={s.window}>
            {current.kind === "home" ? (
              <div className={s.home}>
                <RoomStartChoiceProvider>
                  <RoomStartSample />
                </RoomStartChoiceProvider>
              </div>
            ) : (
              <LandingRoomMessages key={current.kind} locale="ja">
                <div className={s.demo} data-kind={current.kind}>
                  <LandingDemo
                    kind={current.kind}
                    label={current.title.join("")}
                  />
                </div>
              </LandingRoomMessages>
            )}
          </div>
          <div className={s.foot}>
            <nav className={s.bars} aria-label={copy.flowStory.more}>
              {SCENES.map((item, index) => (
                <button
                  key={item.kind}
                  type="button"
                  aria-label={item.title.join("")}
                  aria-current={index === scene ? "step" : undefined}
                  data-done={index < scene || undefined}
                  onClick={() => goTo(index)}
                />
              ))}
            </nav>
            <Cta className={s.cta} />
          </div>
        </section>
        {SCENES.map((item, index) => (
          <i
            key={item.kind}
            aria-hidden="true"
            className={s.snap}
            style={{ top: `${index * 100}dvh` }}
          />
        ))}
      </div>
      <div className={s.rest}>
        <Tail
          folds={["outcomes", "motto", "why", "grouping", "background"]}
          tone="board"
        />
      </div>
    </Page>
  );
}
