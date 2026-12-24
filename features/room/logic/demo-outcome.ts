import type { DemoThemeId } from "@/contracts/demo-theme-id";
import { PRD_SECTION_KEYS, type PrdSectionKey } from "@/contracts/outcome-prd";
import type { BoardImageSource } from "./board-image-input";

// 展示のデモの成果の後に出す、用意した見本の結果。AI は呼ばない。
// 中身は作り物。実際の会の発言・人の名前は入れない。

/** 画面案の見本の枚数。絵の右上に「見本」の印が入っている。 */
const DEMO_MOCKUP_COUNT = 3;

export function demoMockupUrls(theme: DemoThemeId): string[] {
  return Array.from(
    { length: DEMO_MOCKUP_COUNT },
    (_, index) => `/demo/${theme}-${index + 1}.webp`,
  );
}

/** 画面案の見本の ID。ルームごとの板の中で同じにし、二人が同時に押しても 1 組だけ置く。 */
export const DEMO_MOCKUP_IDS = Array.from(
  { length: DEMO_MOCKUP_COUNT },
  (_, index) => `de300000-0000-4000-8000-00000000000${index + 1}`,
);

export async function loadDemoMockups(
  theme: DemoThemeId,
): Promise<BoardImageSource[]> {
  return Promise.all(
    demoMockupUrls(theme).map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      return { kind: "image" as const, blob: await response.blob() };
    }),
  );
}

export type DemoPrd = Readonly<Record<PrdSectionKey, string>>;

const DEMO_PRDS: Record<DemoThemeId, DemoPrd> = {
  lunch: {
    problem:
      "昼休みの半分が、学食の列で終わる。\n座って食べる時間が足りず、次の授業に遅れそうになる。",
    users: "- 2限と3限が続く学生\n- 昼休みに打ち合わせや部活がある学生",
    solution:
      "授業中に頼んで、棚から取るだけの「置きランチ」。\n決まった時間に、番号の棚へ置いておく。",
    screens:
      "1. 今日の置きランチを選ぶ\n2. 受け取る時間と棚を選ぶ\n3. 棚の番号を見て受け取る",
    features:
      "- 11:30 までの注文\n- 時間ごとの混み具合\n- 棚の番号のお知らせ\n- 売り切れの表示",
    metrics:
      "- 受け取りまでの時間：15分 → 1分\n- 1週間に2回以上使う人：30人\n- 取り忘れ：20食に1食より少なく",
    outOfScope: "- 教室への配達\n- 学外のお店の注文",
    openQuestions:
      "- 温かいまま置けるのは何分？\n- 取りに来なかった分はどうする？\n- まず何食から試す？",
  },
  expo: {
    problem:
      "気になるブースがあっても、最初のひと言が出ない。\n見るだけで通りすぎて、作った人と話せずに帰る。",
    users:
      "- ひとりで見に来た人\n- 話したいけれど、きっかけがほしい人\n- 声をかけてよいか迷う出展者",
    solution:
      "胸に貼る「これ聞きたい」シール。\n聞きたいことが先に見えるので、出展者から話しかけられる。",
    screens:
      "1. 聞きたいことを選ぶ\n2. シールの色を決めて印刷する\n3. 話せたブースを残す",
    features:
      "- 質問の例から選ぶ\n- 自分の言葉で書く\n- 受付での印刷\n- 話せたブースの記録",
    metrics:
      "- 1人が話したブース：2つ → 5つ\n- シールを貼った人：来た人の半分\n- 「話しかけやすかった」と答えた人：8割",
    outOfScope: "- 名刺や連絡先の交換\n- ブースの人気投票",
    openQuestions:
      "- 服に貼りたくない人はどうする？\n- 質問の例はいくつあればよい？\n- 印刷の待ち時間は何秒まで？",
  },
  cooking: {
    problem:
      "一人分には多い野菜を買い、使い切れずにだめにする。\nもったいなくて、だんだん自炊をしなくなる。",
    users:
      "- 一人暮らしを始めたばかりの人\n- 週に2〜3回だけ自炊する人\n- 同じ建物に住む人",
    solution:
      "同じ建物の人と、半分ずつ分ける野菜棚。\n余りそうな分を共用の棚に置き、ほしい人が持っていく。",
    screens:
      "1. 今日の棚にある野菜を見る\n2. 半分ゆずる野菜をのせる\n3. もらった野菜で作る1品を見る",
    features:
      "- 棚にある野菜の一覧\n- 写真と量だけの登録\n- 期限の近い順の表示\n- 10分で作れる1品",
    metrics:
      "- 1人が捨てる野菜：月5個 → 1個\n- 棚に置かれる野菜：週10個\n- 1か月後も使う人：半分以上",
    outOfScope: "- 肉や魚、作った料理\n- お金のやりとり",
    openQuestions:
      "- 棚はだれが掃除する？\n- 傷んだ物が置かれたら？\n- 何世帯あれば回る？",
  },
};

export function demoPrdOf(theme: DemoThemeId | undefined): DemoPrd | null {
  return theme ? DEMO_PRDS[theme] : null;
}

/** 企画書に、用意した文のままの節が残っているか。残っている間だけ「見本」の印を出す。 */
export function showsDemoPrd(
  sample: DemoPrd | null,
  bodies: Readonly<Record<string, string>> | null,
): boolean {
  return (
    sample !== null &&
    bodies !== null &&
    PRD_SECTION_KEYS.some((key) => bodies[key] === sample[key])
  );
}
