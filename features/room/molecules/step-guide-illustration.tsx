"use client";

import {
  ArrowRight,
  Check,
  Clock3,
  MessageCircle,
  MousePointer2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { DotVoteKind } from "@/contracts/room-protocol";
import {
  type DotVotePhase,
  DotVoteSticker,
  DotVoteStickerImage,
} from "@/features/dot-vote";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getPaperShadow } from "@/lib/paper-shadow";
import {
  SCAMPER_QUESTION_EXAMPLES,
  STEP_GUIDE_DIAGRAM_COPY,
  type StepGuideDiagramKind,
  stepGuideVoteDiagramCopy,
  withCustomIdeaMapDiagramAxes,
  withoutVotesInDecisionDiagram,
} from "../logic/step-guide-copy";
import { useCustomIdeaMapAxes } from "./idea-map-settings-context";
import {
  useBoardStartPhase,
  useBoardVotingSkipped,
} from "./skipped-steps-context";
import styles from "./step-guide-illustration.module.css";

// 記号の文字でなく、ボードと同じシールの絵を添えて種類を示す。
function StickerLabel({
  kind,
  children,
}: {
  kind: DotVoteKind;
  children: ReactNode;
}) {
  return (
    <p className={styles.label}>
      <DotVoteStickerImage kind={kind} size="result" />
      <span>{children}</span>
    </p>
  );
}

type StepGuideIllustrationProps = {
  kind: StepGuideDiagramKind;
  alt: string;
  // 図に出すシールの名前のフェーズ。課題・問いは「いいね」、アイデアは「需要ありそう」。
  votePhase?: DotVotePhase;
};

/** 盤面の付箋と同じ紙（色・角・影）。案内を閉じた後の盤面と、同じ物だと分かるようにする。 */
function Note({
  children,
  color = "yellow",
  small = false,
  badge = null,
}: {
  children: ReactNode;
  color?: "yellow" | "blue" | "pink";
  small?: boolean;
  /** 盤面と同じく、付箋の右下の角に枠をまたいで貼る票の札。 */
  badge?: ReactNode;
}) {
  return (
    <div
      className={`${styles.note} ${small ? styles.small : ""}`}
      style={{
        backgroundColor: NOTE_COLOR_STYLES[color].backgroundColor,
        boxShadow: getPaperShadow(`guide-${color}`),
      }}
    >
      {children}
      {badge === null ? null : <span className={styles.badge}>{badge}</span>}
    </div>
  );
}

function Arrow() {
  return <ArrowRight aria-hidden className={styles.arrow} />;
}

/** 1-1 の 2 つの絵（付箋を何枚も書く・1 枚に 1 つ書く）。 */
export function WritingGuideIllustration({
  kind,
  alt,
}: {
  kind: "many-notes" | "add-note";
  alt: string;
}) {
  const t = useTranslations("app.stepGuide");
  return (
    <div role="img" aria-label={alt} className={styles.paper}>
      {kind === "many-notes" ? (
        <div className={styles.row}>
          <Note>{t("diagrams.morning")}</Note>
          <Note color="blue">{t("diagrams.forgotten")}</Note>
          <Note color="pink">{t("diagrams.tidying")}</Note>
        </div>
      ) : (
        <div className={styles.row}>
          <div className={styles.dock}>
            <p className={styles.label}>{t("diagrams.onlyYou")}</p>
            <p className={styles.field}>{t("diagrams.writeNote")}</p>
          </div>
          <Arrow />
          <Note>{t("diagrams.recentNoteExample")}</Note>
        </div>
      )}
    </div>
  );
}

// 案内内の図解のみ。ボードのイベント・共有状態へは接続しない。
export function StepGuideIllustration({
  kind,
  alt,
  votePhase = 1,
}: StepGuideIllustrationProps) {
  const locale = useLocale();
  const t = useTranslations("app.stepGuide");
  const customIdeaMapAxes = useCustomIdeaMapAxes();
  const startPhase = useBoardStartPhase();
  // 開始待ちで、このフェーズの投票を外したか。決め方の図で票に触れない。
  const votingSkipped = useBoardVotingSkipped(votePhase);
  const copy = withoutVotesInDecisionDiagram(
    withCustomIdeaMapDiagramAxes(
      locale === "en"
        ? (t.raw("diagrams") as typeof STEP_GUIDE_DIAGRAM_COPY)
        : STEP_GUIDE_DIAGRAM_COPY,
      customIdeaMapAxes,
      locale === "en" ? "en" : "ja",
    ),
    votingSkipped,
    locale === "en" ? "en" : "ja",
  );
  const scamperExamples =
    locale === "en"
      ? (t.raw("scamperExamples") as typeof SCAMPER_QUESTION_EXAMPLES)
      : SCAMPER_QUESTION_EXAMPLES;
  const voteCopy =
    locale === "en"
      ? {
          subjective: "Top pick!",
          objective: votePhase === 3 ? "High potential" : "Like",
          subjectiveRemaining: "Top pick! · 1 vote left",
          objectiveRemaining: `${votePhase === 3 ? "High potential" : "Like"} · 3 votes left`,
          firstVotes: "Top pick: 2 · Potential: 1",
          secondVotes: "Top pick: 1 · Potential: 2",
        }
      : stepGuideVoteDiagramCopy(votePhase);
  let content: ReactNode;
  switch (kind) {
    case "timer":
      content = (
        <div className={styles.row}>
          <p className={styles.label}>
            <Clock3 aria-hidden className="size-8 text-primary" />
            {copy.timer}
          </p>
          <Arrow />
          <Note>{copy.timeRule}</Note>
        </div>
      );
      break;
    case "share-purpose":
      content = (
        <div className={styles.stack}>
          <p className={styles.label}>{copy.exchange}</p>
          <div className={styles.row}>
            <Note>{copy.morning}</Note>
            <Note color="blue">{copy.forgotten}</Note>
            <Note color="pink">{copy.tidying}</Note>
          </div>
        </div>
      );
      break;
    case "share":
      content = (
        <div className={styles.stack}>
          <div className={styles.row}>
            <div className={styles.dock}>
              <p className={styles.label}>{copy.privateNotes}</p>
              <Note>{copy.forgotten}</Note>
            </div>
            <div className={styles.hand}>
              <MousePointer2 aria-hidden />
              {copy.drag}
            </div>
            <div className={styles.dropArea}>
              <p className={styles.label}>{copy.share}</p>
              <Note>{copy.forgotten}</Note>
            </div>
          </div>
          <div className={styles.label}>
            <span>{copy.afterExplanation}</span>
            <span className={styles.fakeButton}>
              <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
              {copy.handOffButton}
            </span>
          </div>
        </div>
      );
      break;
    case "group-purpose":
    case "group":
      content = (
        <div className={styles.row}>
          <div className={styles.scatter}>
            <Note small>{copy.forgotten}</Note>
            <Note small color="pink">
              {copy.tidying}
            </Note>
            <Note small color="blue">
              {copy.check}
            </Note>
          </div>
          <Arrow />
          <div className={styles.grouped}>
            <div className={styles.group}>
              <p className={styles.label}>{copy.belongingsGroup}</p>
              <div className={styles.pair}>
                <Note small>{copy.forgotten}</Note>
                <Note small color="blue">
                  {copy.check}
                </Note>
              </div>
            </div>
            <Note small color="pink">
              {copy.tidying}
            </Note>
          </div>
        </div>
      );
      break;
    case "vote-purpose":
      content = (
        <div className={styles.row}>
          <div className={styles.column}>
            <StickerLabel kind="subjective">{voteCopy.subjective}</StickerLabel>
            <Note>{copy.subjectiveCriterion}</Note>
          </div>
          <div className={styles.column}>
            <StickerLabel kind="objective">{voteCopy.objective}</StickerLabel>
            <Note color="blue">{copy.objectiveCriterion}</Note>
          </div>
        </div>
      );
      break;
    case "vote":
      content = (
        <div className={styles.stack}>
          <div className={styles.row}>
            <div className={styles.dock}>
              <p className={styles.label}>{copy.palette}</p>
              <StickerLabel kind="subjective">
                {voteCopy.subjectiveRemaining}
              </StickerLabel>
              <StickerLabel kind="objective">
                {voteCopy.objectiveRemaining}
              </StickerLabel>
            </div>
            <p className={styles.hand}>
              <span>{copy.attach}</span>
              <span>{copy.returnSticker}</span>
            </p>
            <Note
              badge={(["subjective", "objective"] as const).map((kind) => (
                <DotVoteSticker
                  key={kind}
                  kind={kind}
                  phase={votePhase}
                  count={1}
                  state="result"
                  jitterSeed="step-guide-vote"
                />
              ))}
            >
              {copy.forgotten}
            </Note>
          </div>
          <p className={styles.votes}>{copy.cancelVote}</p>
        </div>
      );
      break;
    case "decision":
      content = (
        <div className={styles.row}>
          <p className={styles.fakeButton}>{copy.startDecision}</p>
          <Arrow />
          <div className={styles.dropArea}>
            <p className={styles.label}>{copy.selectNote}</p>
            <Note color="blue">{copy.morning}</Note>
            {votingSkipped ? null : (
              <p className={styles.votes}>{voteCopy.secondVotes}</p>
            )}
          </div>
        </div>
      );
      break;
    case "decision-purpose":
      content = (
        <div className={styles.stack}>
          <div className={styles.row}>
            <div className={styles.column}>
              <Note>{copy.forgotten}</Note>
              {votingSkipped ? null : (
                <p className={styles.votes}>{voteCopy.firstVotes}</p>
              )}
            </div>
            <div className={styles.column}>
              <Note color="blue">{copy.morning}</Note>
              {votingSkipped ? null : (
                <p className={styles.votes}>{voteCopy.secondVotes}</p>
              )}
            </div>
          </div>
          <p className={styles.label}>
            <MessageCircle aria-hidden className="size-5" />
            {copy.discuss}
          </p>
        </div>
      );
      break;
    case "question-purpose":
      content = (
        <div className={styles.row}>
          <Note>{copy.decidedIssue}</Note>
          <Arrow />
          <Note color="blue">{copy.questionTemplate}</Note>
        </div>
      );
      break;
    case "question-example":
      content = (
        <div className={styles.stack}>
          <p className={styles.label}>{copy.exampleIssue}</p>
          <div className={styles.row}>
            {scamperExamples.map((example) => (
              <div key={example.perspective} className={styles.example}>
                <p className={styles.label}>{example.perspective} →</p>
                <p className={styles.prompt}>{example.prompt}</p>
                <Note color="blue">{example.question}</Note>
              </div>
            ))}
          </div>
          <p className={styles.votes}>{copy.scamper}</p>
        </div>
      );
      break;
    case "solution-purpose":
      content = (
        <div className={styles.row}>
          <Note color="blue">
            {startPhase === 3 ? copy.theme : copy.decidedQuestion}
          </Note>
          <Arrow />
          <Note>{copy.solutionA}</Note>
          <Note color="pink">{copy.solutionB}</Note>
        </div>
      );
      break;
    case "solution-example":
      content = (
        <div className={styles.row}>
          <Note color="blue">{copy.exampleQuestion}</Note>
          <Arrow />
          <div className={styles.column}>
            <Note>
              <span className={styles.noteLabel}>
                {copy.solutionExampleLabel}
              </span>
              {copy.exampleSolution}
            </Note>
          </div>
        </div>
      );
      break;
    case "evaluation-purpose":
      content = (
        <div className={styles.row}>
          <Note>{copy.solution}</Note>
          <Arrow />
          <Note color="blue">{copy.valueQuestion}</Note>
          <Note color="blue">{copy.feasibilityQuestion}</Note>
        </div>
      );
      break;
    case "evaluation":
      content = (
        <div className={styles.map}>
          <p className={styles.label}>{copy.valueAxis}</p>
          <div className={styles.mapArea}>
            <Note small>{copy.solutionA}</Note>
            <Note small color="blue">
              {copy.solutionB}
            </Note>
            <p className={styles.votes}>{copy.reposition}</p>
          </div>
          <p className={styles.label}>{copy.feasibilityAxis}</p>
        </div>
      );
      break;
    default:
      return null;
  }
  return (
    <section aria-label={alt} className={styles.paper}>
      {content}
    </section>
  );
}
