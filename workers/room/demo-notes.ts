// 発表・レビューで「付箋がたくさん出た状態から AI がまとめる」所を見せるための、作り物の付箋。
// 実際の会の発言・人の名前は入れない。言い回しの揺れ・重複・走り書き・どこにも入りにくい物を混ぜ、
// きれいに分かれすぎないようにしている。整理のステップ（1-3）でだけ入れられる（phase.ts の前段で判定）。
import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "../../contracts/board";
import type { DemoNoteSetId } from "../../contracts/demo-notes";
import { AUTO_GROUPING_NOTE_LIMIT } from "./auto-grouping";
import { isRoomClosed } from "./completed-rooms";
import type { MessageHandlers } from "./handler-context";
import { getMemberColor, isMember } from "./members";
import {
  broadcastNoteInserted,
  insertNote,
  listSharedNotes,
  type NoteRow,
  nextStackOrder,
} from "./notes";

// 学生ハッカソンのテーマ探し：学生生活の困りごと。
const HACKATHON = [
  "昼休みの食堂が混みすぎて座れない",
  "学食 12:10 にはもう行列",
  "食堂混雑",
  "昼ごはんを買うだけで休み時間が終わる",
  "購買のパンがすぐ売り切れる",
  "食堂の空いてる時間がわからない",
  "レポートの締切をよく忘れる",
  "課題の提出先が授業ごとにバラバラ",
  "LMSの通知が多すぎて大事なのが埋もれる",
  "締切に前日に気づく",
  "課題かぶりすぎ問題",
  "残ってる課題を一覧で見たい",
  "空き教室がどこかわからない",
  "自習できる場所が少ない",
  "テスト前は図書館の席が全部埋まる",
  "図書館 席とり（荷物だけ置いてある）",
  "みんなで集まって話せる場所がない",
  "電源のある席が少ない",
  "駅からのバスが満員で乗れない",
  "バスの時刻表が紙しかない",
  "自転車置き場が遠い",
  "雨の日の通学がつらい",
  "1限に間に合わない（バス）",
  "サークルの連絡がLINE・Discord・メールに散らばってる",
  "グループワークの日程調整が大変",
  "日程調整 → 結局決まらない",
  "誰が何をやるか決まらない",
  "既読のまま返事が来ない",
  "バイトのシフトと授業が重なる",
  "教科書が高い",
  "先輩から教科書をゆずってもらいたい",
  "奨学金の手続きがわかりにくい",
  "大学のお知らせがどこに出てるかわからない",
  "学内イベントをいつも後から知る",
  "履修登録のルールが複雑",
  "シラバス読みにくい",
  "Wi-Fiが遅い",
  "wifi 教室によってつながらない",
  "傘の忘れ物が多い",
  "眠い",
  "留学生と話すきっかけがない",
  "ゴミの分別がわかりにくい",
  "プリンター いつも紙切れ",
] as const;

// 授業のふりかえり：チーム開発の演習（よかった・困った・次にやることが混ざっている）。
const CLASS_RETRO = [
  "毎回のスタンドアップで状況がわかった",
  "朝会よかった",
  "役割を早めに決めたのがよかった",
  "先生のフィードバックが具体的で助かった",
  "中間発表でコメントをもらえたのがよかった",
  "ペアプロで詰まる時間が減った",
  "ペアプロ楽しい",
  "タスクの見積もりが甘かった",
  "見積もり 全部ズレた",
  "最後の週に作業が集中した",
  "締切前に徹夜になった",
  "発表スライドが前日まで決まらなかった",
  "発表練習の時間がなかった",
  "Gitのコンフリクトで半日つぶれた",
  "mainに直接pushしてしまった",
  "ブランチの使い方が人によって違った",
  "議事録を誰も書いていなかった",
  "決めたことを後で忘れる",
  "Slackのスレッドが追えない",
  "連絡が夜中に来る",
  "休むときの連絡がなかった",
  "作業量に差があった",
  "一部の人に負担が偏った",
  "要件が途中で変わった",
  "何を作るか決めるのに3週かかった",
  "次はタスクを小さく切る",
  "1日1回は進み具合を共有する",
  "発表練習を1回は入れる",
  "PRは必ず誰かがレビューする",
  "議事録当番を回す",
  "決まったことはNotionに書く",
  "途中で一度ユーザーに見せる",
  "教室が寒い",
  "演習の時間が短い",
  "他のチームの作品をもっと見たかった",
  "楽しかった！",
  "AIに頼りすぎたかも",
] as const;

export const DEMO_NOTE_SETS: Record<DemoNoteSetId, readonly string[]> = {
  hackathon: HACKATHON,
  "class-retro": CLASS_RETRO,
};

const PHASE = 1;
const COLUMNS = 8;
// 整理のステップは近い付箋（60px 以内）を自動で 1 つの枠にまとめる。散らした付箋が
// まとまらないよう、ずらした後も付箋の間が 60px より広く空くようにする。
const GAP = 100;
const JITTER = 15;
const ORIGIN = { x: 200, y: 200 };

// 同じ話題の付箋が隣り合わないよう混ぜ（shuffle）、少しずつずらして並べる（人が出したままの盤面に見せる）。
// 行の高さは、その行でいちばん背の高い付箋に合わせる。
export function scatterDemoNotes(
  contents: readonly string[],
  top: number,
  random: () => number = Math.random,
): { x: number; y: number }[] {
  const jitter = () => Math.round((random() * 2 - 1) * JITTER);
  const positions: { x: number; y: number }[] = [];
  let rowTop = top;
  for (let start = 0; start < contents.length; start += COLUMNS) {
    const row = contents.slice(start, start + COLUMNS);
    row.forEach((_, column) => {
      positions.push({
        x: ORIGIN.x + column * (NOTE_WIDTH + GAP) + jitter(),
        y: rowTop + jitter(),
      });
    });
    rowTop +=
      Math.max(
        ...row.map((content) => getNoteHeight(content, NOTE_DEFAULT_FONT_SIZE)),
      ) + GAP;
  }
  return positions;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

export const demoNoteHandlers: MessageHandlers<"demo:notes:add"> = {
  "demo:notes:add": (ctx, message) => {
    const refuse = (text: string) =>
      ctx.reply({ type: "error", code: "forbidden", message: text });
    if (!isMember(ctx.sql, ctx.userId) || isRoomClosed(ctx.sql)) {
      refuse("デモの付箋を入れられません。");
      return;
    }
    const texts = DEMO_NOTE_SETS[message.set];
    const existing = ctx.sql
      .exec<{ count: number }>(
        "SELECT COUNT(*) AS count FROM notes WHERE phase = ?1",
        PHASE,
      )
      .one();
    if (existing.count + texts.length > AUTO_GROUPING_NOTE_LIMIT) {
      refuse(
        `付箋が多すぎるため、デモの付箋を入れられません（${AUTO_GROUPING_NOTE_LIMIT} 枚まで）。`,
      );
      return;
    }
    // 前からある共有付箋とまとまらないよう、そのいちばん下より下に置く。
    const top = Math.max(
      ORIGIN.y,
      ...listSharedNotes(ctx.sql, PHASE).map(
        (note) => note.y + getNoteHeight(note.content, note.fontSize) + GAP,
      ),
    );
    const shuffled = shuffle(texts, Math.random);
    const positions = scatterDemoNotes(shuffled, top);
    const color = getMemberColor(ctx.sql, ctx.userId) ?? "yellow";
    const now = new Date().toISOString();
    for (const [index, content] of shuffled.entries()) {
      const position = positions[index] ?? ORIGIN;
      const note: NoteRow = {
        id: crypto.randomUUID(),
        author_id: ctx.userId,
        content,
        visibility: "shared",
        color,
        font_size: NOTE_DEFAULT_FONT_SIZE,
        x: position.x,
        y: position.y,
        stack_order: nextStackOrder(ctx.sql),
        created_at: now,
        updated_at: now,
        phase: PHASE,
        excluded: false,
      };
      insertNote(ctx.sql, note);
      broadcastNoteInserted(ctx.sql, ctx.broadcaster, note);
    }
  },
};
