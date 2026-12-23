// 見比べの入口。案ごとに 1 画面目と先の 3 場面を見せ、選ぶための事実だけを添える。
import s from "./overview.module.css";
import type { ViewId } from "./views";

const files = import.meta.glob<string>("./shots/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});
const shot = (id: string, index: number) =>
  files[`./shots/${id}-${index}.webp`];

const PLANS: readonly {
  id: ViewId;
  name: string;
  aim: string;
  first: string;
  differs: string;
  reads: string;
  pick?: string;
}[] = [
  {
    id: "1",
    name: "自分の手で 1 周",
    aim: "読む前に触らせる。書く、寄せる、票を入れる、決めるを、その場で自分の手でやれる。",
    first: "真ん中の黄色い付箋「最近、何に困ってる？」",
    differs:
      "今は動きを見て読む LP。この案は 1 画面目が盤面で、操作すると話が進む。",
    reads:
      "減る。141 文のうち 24 文（約 1 割）。5 場面の題と説明のほとんどと、締めの「アイデア出しに困ったときは、これ。」（決めた後にだけ出る）。",
    pick: "使うと何が起きるかを、説明ではなく自分の 1 枚が決まるところまでで分かってもらえるから。",
  },
  {
    id: "2",
    name: "1 枚の盤面を旅する",
    aim: "困りごとから決定までを、1 枚の大きな盤面の上の道のりとして見せる。",
    first: "見出しと、困りごと → 問い → 決定の 3 枚の付箋",
    differs:
      "今は節が縦に積まれる。この案は節がなく、スクロールで盤面の上を動き、最後に引くと全体が見える。",
    reads:
      "ほぼ同じ。7 文だけ減る（「案を急がず、問いから広げよう。」と、絵の中の短い文字）。",
  },
  {
    id: "3",
    name: "決まった 1 枚から、さかのぼる",
    aim: "先に成果を見せ、「どうやって決まったのか」を逆にたどらせる。",
    first: "青地に、決定のはんこが付いた大きな付箋 1 枚",
    differs:
      "今は困りごとから順に進む。この案は順番が逆で、最後が自分の困りごとを書く空の盤面。",
    reads:
      "ほぼ同じ。9 文だけ減る（場面「決めて持ち帰る」の題と説明、絵の中の短い文字）。",
  },
  {
    id: "4",
    name: "まんなかだけ見ればいい",
    aim: "目線を動かさせない。題、盤面、ボタンの場所を固定し、中身と地の色だけを替える。",
    first: "見出しと、真ん中で動く盤面の窓",
    differs:
      "今は場面ごとに絵の位置や大きさが変わる。この案は最後の場面まで、見る場所が 1 か所。",
    reads:
      "減る。141 文のうち 24 文（約 1 割）。5 場面の題と説明のほとんどと、締めの「アイデア出しに困ったときは、これ。」。",
  },
];

const DROPPED = [
  [
    "ふつうの会議と Idea Boost を左右で比べる",
    "ふつうの会議の側に、似せた絵と新しい文が要る。目線も左右に往復する。",
  ],
  [
    "「会議あるある」を 1 つずつ大きく積む",
    "節を縦に積む形が、今の LP と同じになる。",
  ],
  [
    "真ん中の付箋 1 枚が、裏返りながら変わる",
    "見る場所を固定する体験が案 4 と重なる。製品の画面が見えない。",
  ],
  [
    "1 画面だけの LP。押した付箋がその場で開く",
    "押さない人に中身が届かない。固定の良さは案 4 に入れた。",
  ],
  [
    "実際に決まった 3 つの成果を主役にする",
    "成果から見せる話の順が案 3 と重なる。文章を読む量も増える。",
  ],
] as const;

export function Overview({ onOpen }: { onOpen: (id: ViewId) => void }) {
  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1>LP の骨組み 4 案</h1>
        <button type="button" className={s.now} onClick={() => onOpen("now")}>
          <img src={shot("now", 0)} alt="" />
          <span>今の LP を見る</span>
        </button>
      </header>
      {PLANS.map((plan) => (
        <article key={plan.id} className={s.plan}>
          <button
            type="button"
            className={s.shots}
            onClick={() => onOpen(plan.id)}
            aria-label={`案 ${plan.id} を開く`}
          >
            {[0, 1, 2, 3].map((index) => (
              <img key={index} src={shot(plan.id, index)} alt="" />
            ))}
          </button>
          <div className={s.text}>
            <h2>
              案 {plan.id}　{plan.name}
              {plan.pick ? <mark>おすすめ</mark> : null}
            </h2>
            {plan.pick ? <p className={s.pick}>{plan.pick}</p> : null}
            <dl>
              <dt>狙い</dt>
              <dd>{plan.aim}</dd>
              <dt>一番目に入る物</dt>
              <dd>{plan.first}</dd>
              <dt>今の LP との違い</dt>
              <dd>{plan.differs}</dd>
              <dt>検索や AI に読まれる文</dt>
              <dd>{plan.reads}</dd>
            </dl>
            <button
              type="button"
              className={s.open}
              onClick={() => onOpen(plan.id)}
            >
              案 {plan.id} を開く
            </button>
          </div>
        </article>
      ))}
      <footer className={s.foot}>
        <details>
          <summary>変えた文言・新しい文言</summary>
          <p>
            今の LP の文は、どの案でも言い換えていません。足したのは案 1
            だけです。
          </p>
          <ul>
            <li>
              「盤面に貼る」「もう一度」：触る盤面のボタンに名前が要るため。
            </li>
            <li>
              「似た付箋を寄せて、名前を付ける」「共感する付箋にシールを貼る」「結果を見て、課題を1つ決める」：次に何をするかの案内。アプリで今使っている文のままで、LP
              に出すのが新しい。
            </li>
          </ul>
        </details>
        <details>
          <summary>本物の部品を使えなかった所</summary>
          <ul>
            <li>
              案 1
              の盤面は、ルームの画面を丸ごと載せた物ではありません。丸ごとの画面は通信とルームの状態がないと動かないため、本物の付箋、グループ、票、ステップの帯、次へのボタン、リアクションを並べています。
            </li>
            <li>
              案 1 と案 3 の書き込む付箋、案 2 の色の区画と道、案 3
              の線と番号、案 4 の窓の枠は、製品の画面ではなく LP の飾りです。
            </li>
          </ul>
        </details>
        <details>
          <summary>落とした候補と理由</summary>
          <ul>
            {DROPPED.map(([name, why]) => (
              <li key={name}>
                <b>{name}</b>：{why}
              </li>
            ))}
          </ul>
        </details>
        <p className={s.ab}>
          <b>選ばれた後の A/B の見出しの測り方</b>：4
          案とも今の見出しと一言をそのまま使っているので、今の変種（見出しと一言の差し替え）とボタンの計測名を引き継ぎ、骨組みを替えた日で数字の期間を分けて比べ直す。
        </p>
      </footer>
    </main>
  );
}
