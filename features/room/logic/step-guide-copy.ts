import type { AppLocale } from "@/contracts/app-locale";
import { RESULT_STEP_BY_PHASE } from "@/contracts/phase";
import type { StartPhase } from "@/contracts/start-phase";
import {
  DOT_VOTE_CRITERIA,
  type DotVotePhase,
  dotVoteGuidance,
  dotVoteLabels,
} from "@/features/dot-vote";
import { STEP_ONE_ONBOARDING_SLIDES } from "./step-one-onboarding-copy";

export type StepGuideDiagramKind =
  | "timer"
  | "share-purpose"
  | "share"
  | "group-purpose"
  | "group"
  | "vote-purpose"
  | "vote"
  | "decision-purpose"
  | "decision"
  | "question-purpose"
  | "question-example"
  | "solution-purpose"
  | "solution-example"
  | "evaluation-purpose"
  | "evaluation";

export type StepGuideSlide = {
  title: string;
  description: string;
  illustration: StepGuideDiagramKind | "many-notes" | "add-note";
  illustrationAlt: string;
  videoSrc?: string;
  // 図に出すシールの名前のフェーズ。課題・問いは「いいね」、アイデアは「需要ありそう」。
  votePhase?: DotVotePhase;
};

// 共有・投票・決定は3フェーズで同じ操作のため、案内を使い回す。
// 最初に出会うフェーズ1だけ自動で開き、他のフェーズでは「進め方」から開ける。
const SHARE_SLIDES: readonly StepGuideSlide[] = [
  {
    title: "自分の付箋を共有し、みんなの考えを知ろう。",
    description:
      "一人ひとりの考えを伝え合い、チームで考える材料を集めましょう。",
    illustration: "share-purpose",
    illustrationAlt: "一人ひとりの付箋をチームで伝え合う",
  },
  {
    title: "自分の番が来たら発表して、次の人へ交代しよう。",
    description:
      "自分の番が来たら、マイ付箋を出して、ひとこと説明しましょう。説明が終わったら「次の人へ」を押して交代します。順番は画面上部で確かめられます。",
    // 撮影済みの動画は交代ボタンの名前が今の画面と違うため、撮り直すまで図で案内する。
    illustration: "share",
    illustrationAlt:
      "前の人の発表を待ち、自分の番に付箋を共有して発表し、「次の人へ」で交代する流れ",
  },
];

function voteSlides(phase: DotVotePhase): readonly StepGuideSlide[] {
  const labels = dotVoteLabels(phase);
  const { allowance } = dotVoteGuidance(phase);
  return [
    {
      title: "取り組みたい付箋に投票しよう。",
      description: "2種類のシールを、それぞれの基準に合う付箋へ貼ります。",
      illustration: "vote-purpose",
      illustrationAlt: `${labels.subjective}は「${DOT_VOTE_CRITERIA.subjective}」、${labels.objective}は「${DOT_VOTE_CRITERIA.objective}」という基準`,
      votePhase: phase,
    },
    {
      title: `${allowance}を、付箋に貼ろう。`,
      // スマホ縦はドラッグせず、選んで押す形だけになる。PC も同じ操作で貼れるので、こちらを先に書く。
      description: `シールを選んで付箋を押すと貼れます（ドラッグでも貼れます）。${labels.objective}は同じ付箋に重ねて貼れます。シールを選んでいないときに自分のシールを押すと取り消せます。投票中は他の人の票は見えません。`,
      illustration: "vote",
      videoSrc: "/onboarding/step-1-4.webm",
      illustrationAlt: `${allowance}のパレットから付箋にシールを貼り、取り消すと残票が戻る`,
      votePhase: phase,
    },
  ];
}

function decisionSlides(phase: DotVotePhase): readonly StepGuideSlide[] {
  return DECISION_SLIDES.map((slide) => ({ ...slide, votePhase: phase }));
}

const DECISION_SLIDES: readonly StepGuideSlide[] = [
  {
    title: "話し合って、チームで1つに決めよう。",
    description: "票を参考に考えましょう。最多票を必ず選ぶ必要はありません。",
    illustration: "decision-purpose",
    illustrationAlt: "付箋上の票を参考に、チームで1つを話し合う",
  },
  {
    title: "決定するモードで、1枚選ぼう。",
    description:
      "決定するモードで付箋を押すと、チームの決定になります。決定したら、次のステップへ進みましょう。",
    illustration: "decision",
    videoSrc: "/onboarding/step-1-5.webm",
    illustrationAlt: "票を比べ、決定するモードで1枚の付箋を選ぶ流れ",
  },
];

// ステップに入ったとき自動で開く案内。
const STEP_GUIDES = {
  "1-1": STEP_ONE_ONBOARDING_SLIDES,
  "1-2": SHARE_SLIDES,
  "1-3": [
    {
      title: "似ている困りごとを集めよう。",
      description: "共通している内容を見つけ、課題を見渡しましょう。",
      illustration: "group-purpose",
      illustrationAlt: "似た困りごとがまとまり、共通点が見える付箋",
    },
    {
      title: "付箋を動かして、似ているものを近づけよう。",
      description:
        "付箋を移動してグループに整理します。投票はグループでなく付箋1枚ずつに行います。",
      illustration: "group",
      videoSrc: "/onboarding/step-1-3.webm",
      illustrationAlt: "離れた付箋を近づけ、似た困りごとをまとめる流れ",
    },
  ],
  "1-4": voteSlides(1),
  "1-5": decisionSlides(1),
  "2-1": [
    {
      title: "困りごとを、改善方法を考える問いに変えよう。",
      description:
        "決めた課題を見て、「どうしたら私たちは、もっと〇〇できるだろう？」と考えましょう。",
      illustration: "question-purpose",
      illustrationAlt: "決めた課題から改善方法を考える問いへ",
    },
    {
      title: "「置き換える」「削除する」で、問いを広げよう。",
      description: "例の課題：忘れ物が多い。",
      illustration: "question-example",
      illustrationAlt:
        "忘れ物が多いという課題から、SCAMPERの置き換える・削除するで2つの問いを考える例",
    },
  ],
  "3-1": [
    {
      title: "決めた問いに答える解決策を、1枚に1つ書こう。",
      description: "どんな方法ならよくできそうか、思いつくまま考えましょう。",
      illustration: "solution-purpose",
      illustrationAlt: "決めた問いに対し、1枚に1つずつ解決策を考える",
    },
    {
      title: "問いをヒントに、解決策を考えてみよう。",
      description: "問い：どうしたら、記憶に頼らず持ち物を確認できるだろう？",
      illustration: "solution-example",
      illustrationAlt:
        "記憶に頼らず持ち物を確認する問いから、出発前に持ち物を知らせる仕組みを考える例",
    },
  ],
  "3-3": [
    {
      title: "価値と実現のしやすさで、解決策を比べよう。",
      description:
        "誰にどんな価値があるか、どのくらい実現しやすいかを話し合いましょう。",
      illustration: "evaluation-purpose",
      illustrationAlt: "解決策を価値と実現のしやすさの2つの観点で比べる",
    },
    {
      title: "付箋を動かし、みんなで位置を考えよう。",
      description:
        "価値が高いほど上、実現しやすいほど右に置きます。前の共有で置いた付箋の位置を見直せます。",
      illustration: "evaluation",
      videoSrc: "/onboarding/step-3-3.webm",
      illustrationAlt:
        "上ほど価値が高く、右ほど実現しやすい2軸マップで付箋を動かす",
    },
  ],
} satisfies Readonly<Record<string, readonly StepGuideSlide[]>>;

type AutoStepGuideKey = keyof typeof STEP_GUIDES;

// 自動表示する案内の版。既読の記録は本人×ステップ×版ごとに端末へ残す。
// 版を上げると、そのステップの案内を既に見た人にも一度だけ自動表示する。
// 上げるのは、前の案内のとおりに操作すると迷う・誤る変更（操作・決まり・判断基準・
// ボタン名が変わる）のときだけ。言い回し・誤字・図や動画の見た目だけの変更、
// 迷う場合は上げない。新しいステップの案内は1から始める。
// 判断の理由は docs/adr/0029-step-guide-seen-per-user.md を参照する。
const STEP_GUIDE_REVISIONS: Readonly<Record<AutoStepGuideKey, number>> = {
  "1-1": 1,
  // 2: 交代のボタン名が「できた！」から「次の人へ」に変わった。
  "1-2": 2,
  "1-3": 1,
  "1-4": 1,
  "1-5": 1,
  "2-1": 1,
  "3-1": 1,
  "3-3": 1,
};

function isAutoStepGuideKey(phaseKey: string): phaseKey is AutoStepGuideKey {
  return Object.hasOwn(STEP_GUIDES, phaseKey);
}

// 自動では開かないが、「進め方」から開ける案内。同じ種類のステップの案内を使い回す。
const REFERENCE_STEP_GUIDES: Readonly<
  Record<string, readonly StepGuideSlide[]>
> = {
  "2-2": SHARE_SLIDES,
  "2-3": voteSlides(2),
  "2-4": decisionSlides(2),
  "3-2": SHARE_SLIDES,
  "3-4": voteSlides(3),
  "3-5": decisionSlides(3),
};

export function getStepGuideSlides(
  phaseKey: string,
): readonly StepGuideSlide[] {
  return isAutoStepGuideKey(phaseKey) ? STEP_GUIDES[phaseKey] : [];
}

export function getStepGuideRevision(phaseKey: string): number {
  return isAutoStepGuideKey(phaseKey) ? STEP_GUIDE_REVISIONS[phaseKey] : 0;
}

export function getStepGuideReferenceSlides(
  phaseKey: string,
): readonly StepGuideSlide[] {
  return isAutoStepGuideKey(phaseKey)
    ? STEP_GUIDES[phaseKey]
    : (REFERENCE_STEP_GUIDES[phaseKey] ?? []);
}

export const SCAMPER_QUESTION_EXAMPLES = [
  {
    perspective: "置き換える",
    prompt: "頭で覚えることを、別の確認方法に置き換えられない？",
    question: "どうしたら、記憶に頼らず持ち物を確認できるだろう？",
  },
  {
    perspective: "削除する",
    prompt: "出発直前の準備をなくせない？",
    question: "どうしたら、出発前に慌てて準備せずに済むだろう？",
  },
] as const;

export const STEP_GUIDE_DIAGRAM_COPY = {
  timer: "タイマー",
  timeRule: "時間内に取り組もう",
  exchange: "自分の困りごと ↔ みんなの困りごと",
  morning: "朝の支度が大変",
  forgotten: "忘れ物が多い",
  tidying: "片づけが続かない",
  check: "持ち物を確認し忘れる",
  belongingsGroup: "持ち物の困りごと",
  privateNotes: "① マイ付箋",
  drag: "ドラッグ →",
  share: "② ボードへ出して説明",
  afterExplanation: "③ 説明が終わったら",
  handOffButton: "次の人へ",
  subjectiveCriterion: DOT_VOTE_CRITERIA.subjective,
  objectiveCriterion: DOT_VOTE_CRITERIA.objective,
  palette: "パレット（シールの置き場）",
  attach: "貼る →",
  returnSticker: "← 戻す",
  cancelVote: "自分のシールを押す／戻す → 取り消した分の残票が戻る",
  startDecision: "① 決定するモード",
  selectNote: "② 付箋を押す",
  discuss: "票を参考に、話し合って1つ決める",
  decidedIssue: "決めた課題",
  questionTemplate: "どうしたら私たちは、もっと〇〇できるだろう？",
  exampleIssue: "課題：忘れ物が多い",
  scamper:
    "SCAMPER法は7つの視点から発想を広げる方法。ここでは「置き換える」「削除する」の2つを、問いを広げるために応用しています。",
  decidedQuestion: "決めた問い",
  theme: "テーマ",
  solutionA: "解決策 A",
  solutionB: "解決策 B",
  exampleQuestion: SCAMPER_QUESTION_EXAMPLES[0].question,
  solutionExampleLabel: "解決策の例",
  exampleSolution: "出発前に持ち物を知らせる仕組み。",
  solution: "解決策",
  valueQuestion: "価値：誰にどんな価値がある？",
  feasibilityQuestion: "実現のしやすさ：どのくらい実現しやすい？",
  valueAxis: "↑ 価値が高い",
  reposition: "↗ 位置を見直す",
  feasibilityAxis: "実現しやすい →",
} as const;

// 図に出すシールの名前と票の例。シールの名前はフェーズで変わる。
export type StepGuideVoteDiagramCopy = {
  subjective: string;
  objective: string;
  subjectiveRemaining: string;
  objectiveRemaining: string;
  firstVotes: string;
  secondVotes: string;
};

export function stepGuideVoteDiagramCopy(
  phase: DotVotePhase,
): StepGuideVoteDiagramCopy {
  const labels = dotVoteLabels(phase);
  return {
    subjective: labels.subjective,
    objective: labels.objective,
    subjectiveRemaining: `${labels.subjective} 残り1票 → 0票`,
    objectiveRemaining: `${labels.objective} 残り3票 → 2票`,
    firstVotes: `${labels.subjective} 2票 ・ ${labels.objective} 1票`,
    secondVotes: `${labels.subjective} 1票 ・ ${labels.objective} 2票`,
  };
}

// 開始待ちで2軸の名前を変えた部屋では、3-3 の案内を選んだ軸の名前で言う。
// 既定の軸を映した動画は出さず、図だけで見せる。名前を変えていなければ元の案内をそのまま返す。
type CustomAxes = { y: string; x: string } | null;

export function withCustomIdeaMapAxes(
  slides: readonly StepGuideSlide[],
  phaseKey: string,
  axes: CustomAxes,
  locale: AppLocale,
): readonly StepGuideSlide[] {
  if (!axes || phaseKey !== "3-3" || slides.length < 2) return slides;
  const { y, x } = axes;
  const [purpose, evaluation, ...rest] = slides;
  if (!purpose || !evaluation) return slides;
  const english = locale === "en";
  return [
    {
      ...purpose,
      title: english
        ? `Compare solutions by ${y} and ${x}.`
        : `${y}と${x}で、解決策を比べよう。`,
      description: english
        ? `Talk about the ${y} and the ${x} of each solution.`
        : `それぞれの案の${y}と${x}を話し合いましょう。`,
      illustrationAlt: english
        ? `Compare solutions from two angles: ${y} and ${x}`
        : `解決策を${y}と${x}の2つの観点で比べる`,
    },
    {
      ...evaluation,
      videoSrc: undefined,
      description: english
        ? `Higher ${y} goes up, higher ${x} goes right. You can adjust the notes placed while sharing.`
        : `${y}が高いほど上、${x}が高いほど右に置きます。前の共有で置いた付箋の位置を見直せます。`,
      illustrationAlt: english
        ? `Move notes on a map where up is higher ${y} and right is higher ${x}`
        : `上ほど${y}が高く、右ほど${x}が高い2軸マップで付箋を動かす`,
    },
    ...rest,
  ];
}

export function withCustomIdeaMapDiagramAxes<
  Copy extends {
    valueQuestion: string;
    feasibilityQuestion: string;
    valueAxis: string;
    feasibilityAxis: string;
  },
>(copy: Copy, axes: CustomAxes, locale: AppLocale): Copy {
  if (!axes) return copy;
  const { y, x } = axes;
  const english = locale === "en";
  return {
    ...copy,
    valueQuestion: english ? `${y}: how high is it?` : `${y}：どのくらい高い？`,
    feasibilityQuestion: english
      ? `${x}: how high is it?`
      : `${x}：どのくらい高い？`,
    valueAxis: english ? `↑ Higher ${y}` : `↑ ${y}が高い`,
    feasibilityAxis: english ? `Higher ${x} →` : `${x}が高い →`,
  };
}

// 決定のステップの鍵と、決めるものの英語の呼び方。決定のステップは contracts の定義から引く。
const DECISION_TARGETS_EN: Record<string, string> = Object.fromEntries(
  (
    [
      [1, "challenge"],
      [2, "question"],
      [3, "solution"],
    ] as const
  ).map(([phase, target]) => [
    `${phase}-${RESULT_STEP_BY_PHASE[phase]}`,
    target,
  ]),
);

// アイデアから始めた部屋（課題・問いのフェーズを通らない）の 3-1。決めた問いは無いので、
// ルームのテーマに答える案内にする。絵（問いから案を考える例）はそのまま使う。
export function withoutDecidedQuestion(
  slides: readonly StepGuideSlide[],
  phaseKey: string,
  startPhase: StartPhase,
  locale: AppLocale,
): readonly StepGuideSlide[] {
  if (startPhase !== 3 || phaseKey !== "3-1") return slides;
  const english = locale === "en";
  const [purpose, example, ...rest] = slides;
  if (!purpose || !example) return slides;
  return [
    {
      ...purpose,
      title: english
        ? "Write solutions to the room's theme, one per note."
        : "テーマに答える解決策を、1枚に1つ書こう。",
      illustrationAlt: english
        ? "Think of solutions to the theme, one per note"
        : "テーマに対し、1枚に1つずつ解決策を考える",
    },
    {
      ...example,
      title: english
        ? "Use the theme as a hint for solutions."
        : "テーマをヒントに、解決策を考えてみよう。",
      description: english
        ? "Example: How might we check our belongings without relying on memory?"
        : "例：どうしたら、記憶に頼らず持ち物を確認できるだろう？",
    },
    ...rest,
  ];
}

// 開始待ちで投票を外したフェーズの決定。票は無いので、票に触れない説明にし、
// 票を映す動画は出さない（絵だけにする）。アイデアの決定は2軸マップを見て決めることを残す。
export function withoutVotesInDecision(
  slides: readonly StepGuideSlide[],
  phaseKey: string,
  votingSkipped: boolean,
  locale: AppLocale,
): readonly StepGuideSlide[] {
  const target = DECISION_TARGETS_EN[phaseKey];
  if (!votingSkipped || !target) return slides;
  const english = locale === "en";
  const withMap = phaseKey.startsWith("3-");
  const [purpose, decide, ...rest] = slides;
  if (!purpose || !decide) return slides;
  return [
    {
      ...purpose,
      videoSrc: undefined,
      title: english
        ? `Talk it over and choose one ${target} as a team.`
        : purpose.title,
      description: english
        ? withMap
          ? "Compare the shared solutions, using the map as a reference."
          : "Compare the shared notes and talk it over."
        : withMap
          ? "共有した案を、2軸マップも見ながら話し合いましょう。"
          : "共有した付箋を見比べて、話し合いましょう。",
      illustrationAlt: english
        ? "Compare the shared notes and discuss as a team"
        : "共有した付箋を見比べ、チームで1つを話し合う",
    },
    {
      ...decide,
      videoSrc: undefined,
      illustrationAlt: english
        ? "Pick one note in decide mode"
        : "決定するモードで1枚の付箋を選ぶ流れ",
    },
    ...rest.map((slide) => ({ ...slide, videoSrc: undefined })),
  ];
}

export function withoutVotesInDecisionDiagram<Copy extends { discuss: string }>(
  copy: Copy,
  votingSkipped: boolean,
  locale: AppLocale,
): Copy {
  if (!votingSkipped) return copy;
  return {
    ...copy,
    discuss:
      locale === "en" ? "Talk it over and choose one" : "話し合って1つ決める",
  };
}
