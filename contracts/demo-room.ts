// 展示ブースで、短い時間に最後まで通して見せるためのデモのルーム。
// 見本の文は作り物。実際の会の発言・人の名前は入れない。
import { z } from "zod";
import type { PhaseNumber } from "./room-flow";
import type { SkippedSteps } from "./skipped-steps";

export const DEMO_THEME_IDS = ["lunch", "expo", "cooking"] as const;
export const DemoThemeIdSchema = z.enum(DEMO_THEME_IDS);
export type DemoThemeId = z.infer<typeof DemoThemeIdSchema>;

export const DemoRoomSchema = z.object({
  theme: DemoThemeIdSchema,
  // 受け取った本人が、見本を入れられる人（ルームを作った人）か。
  isFacilitator: z.boolean(),
});
export type DemoRoom = z.infer<typeof DemoRoomSchema>;

// 困りごと → 問い → 案 → 投票 → 決定だけを通す。
export const DEMO_SKIPPED_STEPS: SkippedSteps = ["1-3", "1-4", "2-3", "3-3"];
export const DEMO_STEP_MINUTES = 1;
// 次のステップへの予告の長さ。止められる間は残す。
export const DEMO_NOTICE_MS = 3_000;

export type DemoTheme = {
  // ルームのテーマ。一覧や成果でも見本と分かるよう「デモ：」で始める。
  roomName: string;
  // フェーズごとの見本の付箋。課題・問いは先頭を、アイデアは票が集まった物を決める。
  notes: Record<PhaseNumber, readonly string[]>;
};

export const DEMO_THEMES: Record<DemoThemeId, DemoTheme> = {
  lunch: {
    roomName: "デモ：学食の昼休みを楽にするには",
    notes: {
      1: [
        "並んでいるうちに昼休みが終わる",
        "空いている席が、入るまでわからない",
        "食べたかった定食が売り切れている",
        "友だちと時間が合わない",
        "ひとりだと席を取りづらい",
      ],
      2: [
        "どうすれば、並ぶ時間を休み時間に変えられるだろう？",
        "どうすれば、混む前に行く時間をずらせるだろう？",
        "どうすれば、並ばずに受け取れるだろう？",
        "どうすれば、待つのが楽しみになるだろう？",
      ],
      3: [
        "授業中に頼んで、棚から取るだけの「置きランチ」",
        "今の列の長さが、教室のモニターに出る",
        "時間をずらすと小鉢が1つ付く",
        "列の番号だけ取って、外で待てる",
        "日替わりだけの早い列をつくる",
        "並んでいる人どうしで1問クイズ",
      ],
    },
  },
  expo: {
    roomName: "デモ：展示会をもっと楽しむには",
    notes: {
      1: [
        "気になるブースでも、声をかけづらい",
        "どこから見ればいいか迷う",
        "帰るころには何を見たか忘れている",
        "説明が長いと途中で抜けにくい",
        "人気のブースだけ混んでいる",
      ],
      2: [
        "どうすれば、最初のひと言が気軽になるだろう？",
        "どうすれば、見ているだけの人も仲間に入れるだろう？",
        "どうすれば、作った人と自然に話せるだろう？",
        "どうすれば、聞きたいことがすぐ伝わるだろう？",
      ],
      3: [
        "胸に貼る「これ聞きたい」シール",
        "30秒だけ話せる砂時計を各ブースに置く",
        "質問が書いてあるカードを引いて渡す",
        "「見てるだけ」の札を出してもよい",
        "作った人の似顔絵と得意な話をのせた地図",
        "感想を付箋で貼って帰れる壁",
      ],
    },
  },
  cooking: {
    roomName: "デモ：一人暮らしの自炊を続けるには",
    notes: {
      1: [
        "使い切れずに野菜をだめにする",
        "帰ってから作る気力がない",
        "いつも同じ味になる",
        "洗い物がたまる",
        "作っても食べるのは自分だけ",
      ],
      2: [
        "どうすれば、買った野菜を最後まで使えるだろう？",
        "どうすれば、余りそうな物に早く気づけるだろう？",
        "どうすれば、少しだけ買えるだろう？",
        "どうすれば、余った野菜が楽しみになるだろう？",
      ],
      3: [
        "同じ建物の人と、半分ずつ分ける野菜棚",
        "冷蔵庫の写真から今夜の1品が決まる",
        "週末に全部入れる「なんでもスープの日」",
        "あと何日かを野菜が話しかけてくる",
        "1回分だけ量り売りする移動八百屋",
        "余り物だけで作る料理の見せ合い",
      ],
    },
  },
};

// 見本のアイデアを 2 軸マップに置く所（並び順）。x は実現のしやすさ、y は価値。中央は来た人の付箋に空けておく。
export const DEMO_IDEA_POSITIONS: readonly { x: number; y: number }[] = [
  { x: 74, y: 80 },
  { x: 28, y: 84 },
  { x: 82, y: 48 },
  { x: 50, y: 78 },
  { x: 74, y: 18 },
  { x: 24, y: 24 },
];

// 見本の票。アイデアの並び順ごとに、3 人分のイチオシ！と需要ありそうを置く。
export const DEMO_VOTES: readonly {
  subjective: number;
  objective: readonly number[];
}[] = [
  { subjective: 0, objective: [0, 1, 3] },
  { subjective: 0, objective: [0, 2, 4] },
  { subjective: 1, objective: [0, 1, 5] },
];

export function isDemoSample(
  theme: DemoThemeId,
  phase: PhaseNumber,
  content: string,
): boolean {
  return DEMO_THEMES[theme].notes[phase].includes(content);
}
