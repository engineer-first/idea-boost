import { defaultStepPositionOf } from "@/contracts/flow-steps";
import {
  isIdeaDecisionStep,
  isSharingStep,
  type RoomPhase,
} from "@/contracts/phase";
import { ADVANCE_NOTICE_SECONDS } from "@/contracts/room-protocol";
import {
  DOT_VOTE_CRITERIA,
  type DotVotePhase,
  dotVoteGuidance,
  dotVoteLabels,
} from "@/features/dot-vote";

export type FacilitationGuideContent = {
  durationMinutes: number;
  intro: string;
  // そのステップでやることを14字以内で。開始待ちの「全体の流れ」に出す。
  action: string;
  firstAction?: string;
  visualExample?: {
    caption: string;
    items: readonly string[];
    grouped?: boolean;
    flow?: boolean;
  };
  message: string;
  hostMessage: string | null;
  hostTimerGuide?: string;
  purpose?: string;
  steps?: readonly string[];
  example?: string | null;
  completion?: string;
  modalIntro?: string;
  modalTitle?: string;
  modalExamples?: readonly string[];
  modalPurpose?: string | null;
};

const DEFAULT_DETAILS = {
  example: null,
} as const;

// シールの名前はフェーズで変わる（課題・問いは「いいね」、アイデアは「需要ありそう」）。
function dotVoteGuideSteps(phase: DotVotePhase): readonly string[] {
  const labels = dotVoteLabels(phase);
  const guidance = dotVoteGuidance(phase);
  return [
    guidance.target,
    `${labels.subjective}は「${DOT_VOTE_CRITERIA.subjective}」。`,
    `${labels.objective}は「${DOT_VOTE_CRITERIA.objective}」。`,
    guidance.operation,
    guidance.withdrawal,
  ];
}

const FACILITATION_GUIDES: Record<
  1 | 2 | 3,
  Record<number, FacilitationGuideContent>
> = {
  1: {
    1: {
      durationMinutes: 3,
      action: "困ったことを書く",
      firstAction:
        "付箋を書く欄に、最近あった困ったことを1つ書いてEnterを押す。",
      visualExample: {
        caption: "例：1枚に1つ",
        items: ["朝、起きられない", "宿題を忘れる"],
      },
      intro: "まずは、最近あった困ったことを付箋に。1枚に1つずつ書こう。",
      message: "1枚につき1つ書こう。",
      hostMessage: `準備ができたら、誰でも画面上の「次のステップへ」を押せます。押すと全員に${ADVANCE_NOTICE_SECONDS}秒の予告が出て、誰も「まって！」を押さなければ共有へ進みます。`,
      purpose: "まずは一人で考えます。共有するまで、自分だけに見えます。",
      completion:
        "困りごとを1枚に1つ書き、説明できる形にします。時間になると予告が出て共有へ進みます。予告の間に1回だけ1分延長できます。",
      modalIntro: "アイデア出しを始めよう！",
      modalTitle: "最近あった困ったことを付箋に書き出そう。",
      modalExamples: [
        "学校の出席率がまずい",
        "やることの優先順位を決められない",
      ],
    },
    2: {
      durationMinutes: 6,
      action: "一人ずつ話して共有する",
      firstAction: "画面上の「発表中」の名前を確認する。",
      visualExample: {
        caption: "発表の流れ（例）",
        items: ["1人目が話す", "「次の人へ」で交代", "2人目が話す"],
        flow: true,
      },
      intro: "画面上の名前を見て、一人ずつ付箋を説明して共有しよう。",
      message: "画面上の順番に沿って、付箋を説明しながらボードへ動かそう。",
      hostMessage:
        "発表者本人が画面上の「次の人へ」で交代します。最後の人が完了したら、上部で次の操作を選べます。時間切れ後は発表者ごとに1回だけ1分延長でき、延長終了後は自動で交代します。",
      purpose: "一人ずつ話して、全員の考えを聞きます。",
      completion:
        "パスを含む発表順が一巡したら、上部の操作欄から「個人に戻って書き足す」「次のステップへ」を選べます。",
      modalTitle: "作成した付箋をメンバーに共有しよう！",
      modalPurpose: null,
      steps: [
        "自分の番に、付箋を説明しながらボードへドラッグする",
        "話し終えた本人が、画面上の「次の人へ」を押す",
        "付箋を共有できるのは自分の番だけです。ほかの人の発表中は、話を聞こう。",
      ],
    },
    3: {
      durationMinutes: 4,
      action: "似た付箋を集める",
      firstAction: "似ている付箋を2枚、近くに動かす。",
      visualExample: {
        caption: "例：「時間の管理」でまとめる",
        items: ["宿題を忘れる", "予定を忘れる"],
        grouped: true,
      },
      intro: "似ている付箋を近づけよう。集まったグループに名前をつけよう。",
      message: "共有した付箋のうち、似ているものを近づけてグループに分けよう。",
      hostMessage:
        "名前のないまとまりに名前を付け、残りは単独のままでよいことを確認します。誰でも画面上の「次のステップへ」を押せ、予告を経て投票へ進みます。",
      purpose:
        "同じ困りごとを見つけ、次の投票で比べやすくします。似ていない付箋はそのままで大丈夫です。",
      completion:
        "似た課題を寄せ、まとまりに名前を付けます。似ていない付箋は単独で大丈夫です。誰でも「次のステップへ」を押せ、時間になったときも予告を経て投票へ進みます。時間切れの予告の間に1回だけ1分延長できます。",
      modalTitle: "似ている課題を集めて整理しよう！",
      modalPurpose: null,
      steps: [
        "枠ができたら、枠の上の名前を押す",
        "共通する内容を、短い名前にする",
      ],
    },
    4: {
      durationMinutes: 3,
      action: "付箋を選んで投票する",
      firstAction: "画面下のシールを選び、投票したい付箋を押す。",
      visualExample: {
        caption: "使える票",
        items: ["イチオシ！ 1票", "いいね 3票"],
      },
      intro:
        "付箋にイチオシ！1票・いいね3票を貼ろう。シールを押すと取り消せます。",
      message: dotVoteGuidance(1).summary,
      hostMessage:
        "イチオシ！1票・いいね3票を使い切ります。全員が票を使い切ると予告が出て、誰も「まって！」を押さなければ結果へ進みます。",
      purpose: "自分が取り組みたい案と、ほかの人にも役立つ案を選びます。",
      completion:
        "自分が強く共感し取り組みたい付箋への1票と、自分以外にも価値がありそうな付箋への3票を使い切ると完了です。票を取り消すと未完了に戻ります。",
      modalTitle: "解決したい課題に投票しよう！",
      modalPurpose: null,
      steps: dotVoteGuideSteps(1),
    },
    5: {
      durationMinutes: 10,
      action: "課題を1つに決める",
      intro: "投票結果を見て、取り組む課題を1つ話し合おう。",
      message: "投票結果を参考に、取り組む課題をみんなで1つ決めよう。",
      hostMessage:
        "話し合って1つ選び、採用する付箋を確定します。確定したら、誰でも画面上の「次のステップへ」で次へ進めます。",
      ...DEFAULT_DETAILS,
      completion:
        "投票結果を参考に話し合い、取り組む課題を1つ選びます。参加者の誰かが候補を提示し、合意した付箋を明示的に確定します。",
      modalTitle: "取り組む課題を1つに決めよう！",
      modalPurpose: null,
      steps: [
        "投票結果で票が集まった課題を確認する",
        "なぜその課題が重要なのかを話し合う",
        "これから取り組む課題を1つに決める",
        "参加者の誰かが画面下から採用する付箋を選び、1件を確定する",
      ],
    },
  },
  2: {
    1: {
      durationMinutes: 3,
      action: "課題を質問に変える",
      firstAction:
        "決定した課題を読み、付箋を書く欄に問いを書いてEnterを押す。",
      visualExample: {
        caption: "課題から質問へ（例）",
        items: ["学校に来られない", "どうすれば、来やすくなる？"],
        flow: true,
      },
      intro: "決めた課題を、もっとくわしく見てみよう！",
      message: "何をよくしたいのかがわかる質問を、付箋に書こう。",
      hostMessage: `準備ができたら、誰でも画面上の「次のステップへ」を押せます。押すと全員に${ADVANCE_NOTICE_SECONDS}秒の予告が出て、誰も「まって！」を押さなければ共有へ進みます。`,
      purpose: "課題の何が困っているのか、どうなったらよいのかを考えます。",
      example: null,
      completion:
        "採用した課題の何をよくしたいか分かる問いを1枚に1案で書き、共有時に説明できる形にします。案が出ないときは例を参考にし、メンバーへ相談できます。",
      modalIntro: "次は、課題をくわしく見てみよう！",
      modalTitle: "決めた課題を、もっとくわしく見てみよう！",
      modalPurpose: null,
      steps: [
        "課題を見て、何が困っているのかを考える",
        "どうなったらよいかを考える",
        "「どうすれば私たちは〇〇できるだろう？」の形で書く",
      ],
      modalExamples: [
        "課題: 学校に来られない人が多い",
        "質問: どうすれば、学校に来やすくなるだろう？",
      ],
    },
    2: {
      durationMinutes: 6,
      action: "一人ずつ話して共有する",
      firstAction: "画面上の「発表中」の名前を確認する。",
      visualExample: {
        caption: "発表の流れ（例）",
        items: ["1人目が話す", "「次の人へ」で交代", "2人目が話す"],
        flow: true,
      },
      intro: "決めた順番に、問いを1つずつ説明しながら共有しよう。",
      message: "画面上の順番に沿って、付箋を説明しながらボードへ動かそう。",
      hostMessage:
        "発表者本人が画面上の「次の人へ」で交代します。最後の人が完了したら、上部で次の操作を選べます。時間切れ後は発表者ごとに1回だけ1分延長でき、延長終了後は自動で交代します。",
      purpose: "一人ずつ話して、全員の考えを聞きます。",
      completion:
        "パスを含む発表順が一巡したら、上部の操作欄から「個人に戻って書き足す」「次のステップへ」を選べます。",
      modalTitle: "作成した問いをメンバーに共有しよう！",
      modalPurpose: null,
      steps: [
        "自分の番に、問いを説明しながらボードへドラッグする",
        "話し終えた本人が、画面上の「次の人へ」を押す",
        "付箋を共有できるのは自分の番だけです。ほかの人の発表中は、話を聞こう。",
      ],
    },
    3: {
      durationMinutes: 4,
      action: "付箋を選んで投票する",
      firstAction: "画面下のシールを選び、投票したい付箋を押す。",
      visualExample: {
        caption: "使える票",
        items: ["イチオシ！ 1票", "いいね 3票"],
      },
      intro:
        "付箋にイチオシ！1票・いいね3票を貼ろう。シールを押すと取り消せます。",
      message: dotVoteGuidance(2).summary,
      hostMessage:
        "全員が票を使い切ると予告が出て、誰も「まって！」を押さなければ結果へ進みます。時間切れの予告の間に1回だけ1分延長できます。",
      purpose: "自分が取り組みたい案と、ほかの人にも役立つ案を選びます。",
      completion:
        "自分が強く共感し取り組みたい付箋への1票と、自分以外にも価値がありそうな付箋への3票を使い切ります。全員の投票がそろってから結果へ進みます。",
      modalTitle: "アイデアが広がりそうな問いに投票しよう！",
      modalPurpose: null,
      steps: dotVoteGuideSteps(2),
    },
    4: {
      durationMinutes: 10,
      action: "問いを1つに決める",
      intro: "投票結果を見て、アイデアが広がる問いを1つ話し合おう。",
      message: "投票結果を参考に、問いをみんなで1つ決めよう。",
      hostMessage:
        "話し合って1つ選び、参加者の誰かが採用する付箋を確定します。確定したら、誰でも画面上の「次のステップへ」で次へ進めます。",
      ...DEFAULT_DETAILS,
      completion:
        "次に解決策を考える問いを話し合って1つ選びます。参加者の誰かが採用する付箋を確定したら、次フェーズのアイデアを書くステップへ進みます。",
      modalTitle: "次に考える問いを1つに決めよう！",
      modalPurpose: null,
      steps: [
        "投票結果で票が集まった問いを確認する",
        "その問いからアイデアを広げられそうか話し合う",
        "次のフェーズで使う問いを1つに決める",
        "参加者の誰かが画面下から採用する問いを選び、1件を確定する",
      ],
    },
  },
  3: {
    1: {
      durationMinutes: 5,
      action: "解決策を書き出す",
      intro: "決めた問いに対する解決策を付箋に。実現方法を気にしすぎず書こう。",
      message:
        "決定した問いをもとに、解決策を付箋に書き出そう。時間になったらみんなと次の進め方を選ぼう。",
      hostMessage: `説明できる形になったら、誰でも画面上の「次のステップへ」を押せます。押すと全員に${ADVANCE_NOTICE_SECONDS}秒の予告が出て、誰も「まって！」を押さなければ共有へ進みます。`,
      ...DEFAULT_DETAILS,
      completion:
        "採用した問いへの解決策を1枚に1案で書き、どんな助けになる案か説明できる形にします。実現方法の詳細を詰め切る必要はありません。",
      modalIntro: "最後は、解決策を考えよう！",
      modalTitle: "決めた問いに対する解決策を書き出そう",
      modalPurpose: null,
      steps: [
        "決定した問いを読み返す",
        "実現方法を気にしすぎず、思いついた案を書き出す",
        "1枚の付箋に1つの解決策を書く",
      ],
      modalExamples: [
        "スマホアプリで残りの休める日数が簡単にわかる。",
        "pcのgoogle拡張機能でwebから簡単に確認できる。",
      ],
    },
    2: {
      durationMinutes: 6,
      action: "一人ずつ話して共有する",
      firstAction: "画面上の「発表中」の名前を確認する。",
      visualExample: {
        caption: "発表の流れ（例）",
        items: ["1人目が話す", "「次の人へ」で交代", "2人目が話す"],
        flow: true,
      },
      intro: "一人ずつ解決策を説明し、2軸マップへ仮置きしよう。",
      message:
        "一人ずつ解決策を説明し、価値と実現のしやすさを考えて2軸マップへ置こう。",
      hostMessage:
        "発表者本人が画面上の「次の人へ」で交代します。最後の人が完了したら、上部で次の操作を選べます。時間切れ後は発表者ごとに1回だけ1分延長でき、延長終了後は自動で交代します。",
      purpose: "一人ずつ話して、全員の考えを聞きます。",
      completion:
        "パスを含む発表順が一巡し、共有する案を2軸マップへ仮置きしたら、共有し忘れがないか確認して次へ進めます。評価位置は次のステップで見直せます。",
      modalTitle: "解決策を共有してマップに置こう！",
      modalPurpose: null,
      steps: [
        "自分の番に、解決策を説明しながらマップへドラッグする",
        "話し終えた本人が、画面上の「次の人へ」を押す",
        "付箋を共有できるのは自分の番だけです。ほかの人の発表中は、話を聞こう。",
      ],
    },
    3: {
      durationMinutes: 7,
      action: "付箋を動かして比べる",
      firstAction: "解決策を1枚選び、話し合いながらマップで動かす。",
      visualExample: {
        caption: "マップの読み方",
        items: ["上ほど価値が高い", "右ほど実現しやすい"],
      },
      intro: "付箋を動かして比べよう。上ほど価値が高く、右ほど実現しやすい。",
      message:
        "付箋を動かし、縦軸の「価値」と横軸の「実現のしやすさ」で評価しよう。",
      hostMessage:
        "各案の位置を見て、準備ができたら誰でも画面上の「次のステップへ」を押せます。予告を経て投票へ進みます。時間切れの予告の間に1回だけ1分延長できます。",
      purpose: "どの案に価値があり、実現できそうかを比べます。",
      completion:
        "各案の価値と実現のしやすさを話し、だいたいの位置を決めます。位置が決まったら、みんなに確認し、画面上の「次のステップへ」で投票へ進めます。",
      modalTitle: "解決策を価値と実現のしやすさで比べよう！",
      modalPurpose: null,
      steps: [
        "上にあるほど価値が高く、右にあるほど実現しやすいことを確認する",
        "解決策について話し合いながら付箋を移動する",
        "全員が納得できる位置を決める",
      ],
    },
    4: {
      durationMinutes: 3,
      action: "付箋を選んで投票する",
      firstAction: "画面下のシールを選び、投票したい付箋を押す。",
      visualExample: {
        caption: "使える票",
        items: ["イチオシ！ 1票", "需要ありそう 3票"],
      },
      intro:
        "付箋にイチオシ！1票・需要ありそう3票を貼ろう。シールを押すと取り消せます。",
      message: dotVoteGuidance(3).summary,
      hostMessage:
        "全員が票を使い切ると予告が出て、誰も「まって！」を押さなければ結果へ進みます。時間切れの予告の間に1回だけ1分延長できます。",
      purpose: "自分が取り組みたい案と、ほかの人にも役立つ案を選びます。",
      completion:
        "自分が強く共感し取り組みたい付箋への1票と、自分以外にも価値がありそうな付箋への3票を使い切ります。全員の投票がそろってから結果へ進みます。",
      modalTitle: "採用したい解決策に投票しよう！",
      modalPurpose: null,
      steps: [
        "上ほど価値が高く、右ほど実現しやすいことを確認する",
        ...dotVoteGuideSteps(3),
      ],
    },
    5: {
      durationMinutes: 10,
      action: "解決策を1つに決める",
      intro: "投票結果とマップを見て、取り組む解決策を1つ話し合おう。",
      message: "投票結果を参考に、採用する解決策をみんなで1つ決めよう。",
      hostMessage:
        "1つに決定して付箋を確定したら、参加者の誰でも成果を公開できます。",
      ...DEFAULT_DETAILS,
      completion:
        "話し合って採用する案を1つ選び、参加者の誰かがその付箋を確定します。確定後、参加者の誰でも右上の「完了して成果を表示」を押し、確認して完了します。",
      modalTitle: "採用する解決策を1つに決めよう！",
      modalPurpose: null,
      steps: [
        "投票結果とマップ上の位置を確認する",
        "上ほど価値が高く、右ほど実現しやすいことを確認する",
        "解決策の価値と実現のしやすさを話し合う",
        "実際に取り組む解決策を1つに決める",
        "参加者の誰かが画面下から採用する解決策を選び、1件を確定する",
        "参加者の誰でも画面右上の「完了して成果を表示」を押し、確認して完了する",
      ],
    },
  },
};

export function getFacilitationGuide(
  phase: RoomPhase,
): FacilitationGuideContent | null {
  // フリーボードは進め方を案内しない（白板として自由に使う）。
  if (phase.kind !== "step") return null;
  // 並べ替えた並び（ADR 0045）でも、そのステップの識別子（足したステップは同じ種類）の案内を使う。
  const position = defaultStepPositionOf(phase);
  const guide = FACILITATION_GUIDES[position.phase][position.step];
  return {
    ...guide,
    hostTimerGuide: isSharingStep(phase)
      ? "発表ごとのタイマーは自動で始まります。本人の「次の人へ」で交代します。時間切れ後は1回だけ1分延長でき、延長終了後は自動で交代します。最後の人が完了したら、上部で次の操作を選べます。"
      : isIdeaDecisionStep(phase)
        ? "進め方の案内を閉じると規定時間のタイマーが自動で始まります。採用案を確定したら、右上の「完了して成果を表示」で成果を公開します。1分延長は1回だけで、成果の公開は自動で行いません。"
        : `進め方の案内を閉じると規定時間のタイマーが自動で始まります。誰でもいつでも画面上の「次のステップへ」を押せ、全員に${ADVANCE_NOTICE_SECONDS}秒の予告が出て、誰も「まって！」を押さなければ進みます。時間になったときも同じ予告が出て進み、予告の間に1回だけ1分延長できます。投票や採用などの条件が揃っていない間は、揃うまで待ちます。`,
  };
}
