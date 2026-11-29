import type { AppLocale } from "@/contracts/app-locale";

export type HmwHint = {
  readonly id: string;
  readonly word: string;
  readonly perspective: "誰" | "何" | "いつ" | "どこ" | "なぜ" | "どう";
  readonly template: string;
};

// 各組は異なる観点の3語。文型は語ごとに用意し、課題の活用・意味を推測しない。
// 決定課題を差し込む型を基本とし、課題を直接含まない聞き取り型（インタビュー形式）も残す。
export const HMW_HINT_GROUPS = [
  [
    {
      id: "enjoy",
      word: "楽しみ",
      perspective: "どう",
      template: "どうやったら「{issue}」を楽しめるだろう？",
    },
    {
      id: "prevent",
      word: "先回り",
      perspective: "いつ",
      template: "どうしたら、「{issue}」という状況を前もって防げるか？",
    },
    {
      id: "cooperate",
      word: "助け合う",
      perspective: "誰",
      template:
        "どうしたら、周りの人と協力して「{issue}」という困りごとに対処できるか？",
    },
  ],
  [
    {
      id: "reduce",
      word: "減らす",
      perspective: "何",
      template: "どうしたら、「{issue}」が起きる回数を減らせるか？",
    },
    {
      id: "motivation",
      word: "やる気",
      perspective: "どこ",
      template: "どうしたら、「{issue}」にやる気を持って取り組めるだろう？",
    },
    {
      id: "reason",
      word: "理由",
      perspective: "なぜ",
      template: "そもそもなぜ「{issue}」に困っているの？",
    },
  ],
  [
    {
      id: "avoid",
      word: "回避",
      perspective: "どう",
      template:
        "どうしたら、「{issue}」という困りごとをそもそも避けられるだろう？",
    },
    {
      id: "time",
      word: "時間を変える",
      perspective: "いつ",
      template: "どうしたら、行動する時間を変えて「{issue}」に対処できるか？",
    },
    {
      id: "standpoint",
      word: "立場",
      perspective: "誰",
      template: "自分以外の気持ちになって考えてみたら考え方は変わるだろうか？",
    },
  ],
  [
    {
      id: "divide",
      word: "分ける",
      perspective: "何",
      template:
        "どうしたら、「{issue}」という困りごとを小さく分けて取り組めるか？",
    },
    {
      id: "environment",
      word: "環境を変える",
      perspective: "どこ",
      template: "どうしたら、周りの環境を変えて「{issue}」に対処できるか？",
    },
    {
      id: "assumption",
      word: "当たり前を疑う",
      perspective: "なぜ",
      template: "「{issue}」について、当たり前だと思っていることは何だろう？",
    },
  ],
] as const satisfies readonly (readonly [HmwHint, HmwHint, HmwHint])[];

type HmwHintId = (typeof HMW_HINT_GROUPS)[number][number]["id"];

// 英語の語と文型。課題は参加者が書いた原文のまま差し込む。
const HMW_HINTS_EN: Record<HmwHintId, Pick<HmwHint, "word" | "template">> = {
  enjoy: {
    word: "Enjoy",
    template: "How might we make “{issue}” something to enjoy?",
  },
  prevent: {
    word: "Get ahead",
    template: "How might we prevent “{issue}” before it happens?",
  },
  cooperate: {
    word: "Help each other",
    template:
      "How might we work with the people around us to deal with “{issue}”?",
  },
  reduce: {
    word: "Reduce",
    template: "How might we reduce how often “{issue}” happens?",
  },
  motivation: {
    word: "Motivation",
    template: "How might we feel more motivated to tackle “{issue}”?",
  },
  reason: {
    word: "Reason",
    template: "Why is “{issue}” a problem in the first place?",
  },
  avoid: {
    word: "Avoid",
    template: "How might we avoid having to deal with “{issue}” at all?",
  },
  time: {
    word: "Change the timing",
    template: "How might we deal with “{issue}” by acting at a different time?",
  },
  standpoint: {
    word: "Standpoint",
    template:
      "Would we think differently if we put ourselves in someone else’s shoes?",
  },
  divide: {
    word: "Break it down",
    template: "How might we break “{issue}” into smaller parts to work on?",
  },
  environment: {
    word: "Change the setting",
    template: "How might we deal with “{issue}” by changing our surroundings?",
  },
  assumption: {
    word: "Question assumptions",
    template: "What do we take for granted about “{issue}”?",
  },
};

/** 表示言語に合わせた語と文型を返す。日本語は定義そのもの。 */
export function localizeHmwHint(hint: HmwHint, locale: AppLocale): HmwHint {
  if (locale === "ja") return hint;
  return { ...hint, ...HMW_HINTS_EN[hint.id as HmwHintId] };
}

export function buildHmwHintQuestion(
  decidedIssue: string | null,
  hint: HmwHint,
): string | null {
  // 聞き取り型は課題に依存しないので、課題がなくても文型のまま返す。
  if (!hint.template.includes("{issue}")) return hint.template;
  const issue = decidedIssue?.trim();
  if (!issue) return null;
  // 関数で置換し、課題中の $& や {issue} も通常の本文として保持する。
  return hint.template.replace("{issue}", () => issue);
}
