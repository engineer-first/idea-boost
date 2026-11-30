import type { AppLocale } from "@/contracts/app-locale";
import {
  type Assumption,
  type AssumptionEvidence,
  type AssumptionImportance,
  type AssumptionMap,
  type ExperimentMethod,
  FOLLOW_THROUGH_ASSUMPTIONS_MAX,
  FOLLOW_THROUGH_DRAFT_MAX,
  FOLLOW_THROUGH_PANELS_MIN,
  FOLLOW_THROUGH_PREMORTEM_MAX,
  type FollowThroughResponse,
  type PremortemReason,
} from "@/contracts/outcome-follow-through";

/**
 * 前提マップの区分。重要なのに根拠がない（test-first）を最初に試す候補にする。
 * known：重要で根拠もある。later：重要でなく根拠もない。ignore：重要でなく根拠がある。
 */
export type AssumptionQuadrant =
  | "test-first"
  | "known"
  | "later"
  | "ignore"
  | "unplaced";

export function assumptionQuadrant(item: Assumption): AssumptionQuadrant {
  if (!item.importance || !item.evidence) return "unplaced";
  if (item.importance === "high")
    return item.evidence === "weak" ? "test-first" : "known";
  return item.evidence === "weak" ? "later" : "ignore";
}

/** 前提マップへの 1 回の操作。保存が重なったら、最新のマップへ当て直す。 */
export type AssumptionChange =
  | { kind: "add"; item: Assumption }
  | {
      kind: "place";
      id: string;
      importance: AssumptionImportance | null;
      evidence: AssumptionEvidence | null;
    }
  | { kind: "first"; id: string | null }
  | { kind: "remove"; id: string };

/** 当てられないとき（もう無い前提・上限・重複・印を付けられない前提）は null。 */
export function applyAssumptionChange(
  map: AssumptionMap,
  change: AssumptionChange,
): AssumptionMap | null {
  const has = (id: string) => map.items.some((item) => item.id === id);
  if (change.kind === "add")
    return map.items.length >= FOLLOW_THROUGH_ASSUMPTIONS_MAX ||
      has(change.item.id)
      ? null
      : { ...map, items: [...map.items, change.item] };
  if (change.kind === "first") {
    if (change.id === null) return { ...map, firstId: null };
    const target = map.items.find((item) => item.id === change.id);
    return target && assumptionQuadrant(target) === "test-first"
      ? { ...map, firstId: change.id }
      : null;
  }
  if (!has(change.id)) return null;
  if (change.kind === "remove")
    return {
      items: map.items.filter((item) => item.id !== change.id),
      firstId: map.firstId === change.id ? null : map.firstId,
    };
  const items = map.items.map((item) =>
    item.id === change.id
      ? { ...item, importance: change.importance, evidence: change.evidence }
      : item,
  );
  const first = items.find((item) => item.id === map.firstId);
  return {
    items,
    // 印の付いた前提を「重要なのに根拠がない」から動かしたら、印を外す。
    firstId:
      first && assumptionQuadrant(first) === "test-first" ? map.firstId : null,
  };
}

export type PremortemChange =
  | { kind: "add"; reason: PremortemReason }
  | { kind: "remove"; id: string };

export function applyPremortemChange(
  reasons: readonly PremortemReason[],
  change: PremortemChange,
): PremortemReason[] | null {
  if (change.kind === "add")
    return reasons.length >= FOLLOW_THROUGH_PREMORTEM_MAX ||
      reasons.some((reason) => reason.id === change.reason.id)
      ? null
      : [...reasons, change.reason];
  return reasons.some((reason) => reason.id === change.id)
    ? reasons.filter((reason) => reason.id !== change.id)
    : null;
}

/** 学生ハッカソンの既定は、いちばん手軽に実体験を聞ける「5 人に聞く」。 */
export const DEFAULT_EXPERIMENT_METHOD: ExperimentMethod = "interview-five";

const BLANKS = {
  ja: { who: "［誰］", problem: "［困りごと］", idea: "［案］" },
  en: { who: "[who]", problem: "[problem]", idea: "[idea]" },
} as const satisfies Record<AppLocale, Record<string, string>>;

type Parts = {
  who: string;
  problem: string;
  idea: string;
  alternative: string;
  difference: string;
};

const TEMPLATES: Record<
  AppLocale,
  Record<ExperimentMethod, (parts: Parts) => string[]>
> = {
  ja: {
    "interview-five": (p) => [
      "【5 人に聞く：質問の下書き】",
      `聞く相手：${p.who}（5 人）`,
      `1. 最近「${p.problem}」と感じたのは、いつ、どんな場面でしたか？`,
      "2. そのとき、実際にどうしましたか？",
      p.alternative
        ? `3. ほかに試した方法はありますか？（${p.alternative} など）`
        : "3. ほかに試した方法はありますか？",
      "4. それに、どれくらいの時間やお金を使いましたか？",
      "5. 一番面倒だったのは、どこですか？",
      "6. このことで、ほかに話を聞くとよい人はいますか？",
      "※ 案の説明や、使うかどうかは最後まで聞かない。話してくれた実体験を書き留める。",
    ],
    "landing-page": (p) => [
      "【申込みページの告知文】",
      `見出し：${p.idea}`,
      `${p.who}で、「${p.problem}」に困っていませんか？`,
      p.difference
        ? `${p.idea}を準備しています。${p.difference}。`
        : `${p.idea}を準備しています。`,
      "ボタン：先行案内を受け取る",
      "※ まだ準備中だと正直に書き、申し込んだ人には後で連絡する。測るもの：見た人のうち申し込んだ人の割合。",
    ],
    concierge: (p) => [
      "【人の手で代わりにやる：募集文】",
      `${p.who}の方へ。「${p.problem}」を、まずは私たちが手作業でお手伝いします（${p.idea}の試作です）。`,
      "24 時間以内・先着 3 名まで。",
      "進め方：1. 申し込みを受ける 2. 手作業で代わりにやる 3. 終わったら、よかった点と困った点を聞く",
      "※ 測るもの：頼んだ人が、もう一度頼みたいと言うか。",
    ],
    "paper-prototype": (p) => [
      "【紙の模型：見せるときの頼み方】",
      `作る紙の画面：1. 最初の画面 2. ${p.idea}の中心の画面 3. 終わった後の画面`,
      `頼み方：「${p.problem}を解決するつもりで、この紙の画面を指で操作してみてください。考えていることを声に出してください。」`,
      "見ること：迷った所、止まった所、口にした言葉",
      "※ 説明しすぎず、黙って見る。",
    ],
  },
  en: {
    "interview-five": (p) => [
      "[Ask five people: question draft]",
      `Who to ask: ${p.who} (5 people)`,
      `1. When did you last run into "${p.problem}"? What was the situation?`,
      "2. What did you actually do then?",
      p.alternative
        ? `3. Did you try anything else? (for example, ${p.alternative})`
        : "3. Did you try anything else?",
      "4. How much time or money did it take?",
      "5. What was the most annoying part?",
      "6. Who else should we talk to about this?",
      "Note: Do not pitch the idea or ask whether they would use it. Write down the real stories they tell.",
    ],
    "landing-page": (p) => [
      "[Sign-up page copy]",
      `Headline: ${p.idea}`,
      `Are you ${p.who} struggling with "${p.problem}"?`,
      p.difference
        ? `We are preparing ${p.idea}. ${p.difference}.`
        : `We are preparing ${p.idea}.`,
      "Button: Get early access",
      "Note: Say honestly that it is not ready yet, and contact people who sign up later. Measure: the share of visitors who sign up.",
    ],
    concierge: (p) => [
      "[Do it by hand: invitation]",
      `For ${p.who}: we will help with "${p.problem}" by hand first (a trial of ${p.idea}).`,
      "Within 24 hours, first 3 people only.",
      "Steps: 1. Take requests 2. Do it for them by hand 3. Afterwards, ask what helped and what did not",
      "Note: Measure whether people ask for it again.",
    ],
    "paper-prototype": (p) => [
      "[Paper prototype: how to ask]",
      `Paper screens to make: 1. First screen 2. The core screen of ${p.idea} 3. The screen after finishing`,
      `How to ask: "Imagine you want to solve ${p.problem}. Use these paper screens with your finger and think aloud."`,
      "Watch for: where they hesitate, where they stop, and what they say",
      "Note: Do not over-explain. Watch quietly.",
    ],
  },
};

/**
 * ミニ実験の手書きの雛形。仮説と決まった内容を入れ、空いた所は穴のまま残す。AI は使わない。
 */
export function draftExperiment(
  method: ExperimentMethod,
  data: Pick<FollowThroughResponse, "plan" | "source">,
  locale: AppLocale,
): string {
  const { hypothesis } = data.plan;
  const blanks = BLANKS[locale];
  const parts: Parts = {
    who: hypothesis.who.trim() || blanks.who,
    problem:
      hypothesis.problem.trim() || data.source.issue.trim() || blanks.problem,
    idea: data.source.idea.trim() || hypothesis.method.trim() || blanks.idea,
    alternative: hypothesis.alternative.trim(),
    difference: hypothesis.difference.trim(),
  };
  return TEMPLATES[locale]
    [method](parts)
    .join("\n")
    .slice(0, FOLLOW_THROUGH_DRAFT_MAX);
}

/** 書いていなければ 6 コマの空欄から始める。 */
export function storyboardPanels(panels: readonly string[]): string[] {
  return panels.length >= FOLLOW_THROUGH_PANELS_MIN
    ? [...panels]
    : [
        ...panels,
        ...Array.from(
          { length: FOLLOW_THROUGH_PANELS_MIN - panels.length },
          () => "",
        ),
      ];
}

/** 折り返した行を、コマに入る行数までにし、入らなければ最後の行を「…」で終える。 */
export function clampLines(
  lines: readonly string[],
  maxLines: number,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  if (lines.length <= maxLines) return [...lines];
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1] ?? "";
  while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}
