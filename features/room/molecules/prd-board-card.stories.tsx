import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PrdBoardCard } from "./prd-board-card";

const meta = {
  title: "Room/PrdBoardCard",
  component: PrdBoardCard,
  decorators: [
    (Story) => (
      <div className="relative h-[820px] w-[660px] bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: {
    x: 40,
    y: 24,
    sections: [
      {
        key: "problem",
        label: "課題",
        body: "部室の備品がどこにあるか分からず、毎回探している",
        byAi: false,
      },
      { key: "users", label: "使う人", body: "", byAi: false },
      {
        key: "solution",
        label: "解決策",
        body: "棚に QR を貼り、持ち出しと返却をスマホで 1 タップ記録",
        byAi: false,
      },
      {
        key: "screens",
        label: "画面と流れ",
        body: "盤面の画面（写した時点）\n- 画面 1（画像）\n- 画面 2（コード）：見出し: 返却する",
        byAi: false,
      },
      {
        key: "features",
        label: "機能",
        body: "· 棚ごとの QR を読むと、その棚の備品と持ち出し中が出る",
        byAi: true,
      },
      { key: "metrics", label: "成功の指標", body: "", byAi: false },
      { key: "outOfScope", label: "やらないこと", body: "", byAi: false },
      { key: "openQuestions", label: "残る問い", body: "", byAi: false },
    ],
    getZoom: () => 1,
    onMove: fn(),
    onResize: fn(),
    onViewChange: fn(),
  },
} satisfies Meta<typeof PrdBoardCard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 節の名前と書いた文を全部出す（札の中は動かさず、中身に合わせて下へ伸びる）。AI が書いたままの節には印を添える。上の帯を引きずって動かし、角を引いて大きさを変える。 */
export const Default: Story = { name: "書きかけ" };

/** 角を引いて大きくした札。文字ごと同じ比で大きくなり、折り返しは変わらない。 */
export const Resized: Story = { name: "大きくした", args: { width: 540 } };

/** 盤面を小さく見ているときの札。角のつまみは画面の上で同じ大きさのまま、上の帯のボタンと見出しに被らない。 */
export const ZoomedOut: Story = {
  name: "盤面を小さく見ている",
  args: { zoom: 0.5, getZoom: () => 0.5, onSelect: fn() },
  decorators: [
    (Story) => (
      <div className="origin-top-left scale-50">
        <Story />
      </div>
    ),
  ],
};

/** 大きさを変えられないとき（スマホ縦）。角のつまみを出さない。 */
export const NotResizable: Story = {
  name: "大きさを変えられない",
  args: { onResize: undefined },
};

/** 横・全画面で開いていて節の一覧を出している間も、いま一緒に書いている人の名札を出す。 */
export const WithPeers: Story = {
  name: "一緒に書いている人",
  args: { peers: [{ clientId: 2, name: "メンバーB", colorId: "green" }] },
};

export const Loading: Story = {
  name: "読み込み中",
  args: { sections: null },
};

/** 札の上でその場で書くとき。中身は ContinuationPrd の stories で確かめる。 */
export const WithSheet: Story = {
  name: "その場で書く枠",
  args: {
    children: (
      <p className="text-sm text-muted-foreground">
        ここに PRD の文書が入ります。
      </p>
    ),
  },
};

export const Unavailable: Story = {
  name: "読み込めない",
  args: { sections: null, unavailable: true },
};

/** 続きのキャンバスで選んだ札（選んだ物から AI に頼む）。見出しの「PRD」を押して選ぶ。 */
export const Selected: Story = {
  name: "選んでいる",
  args: { selected: true, onSelect: fn() },
};
