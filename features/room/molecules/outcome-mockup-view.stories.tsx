import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { type MockupCardItem, OutcomeMockupView } from "./outcome-mockup-view";

// 縮小画像の代わり。スマホの画面の形をした淡い四角。
const picture = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#eef2f7"/><rect x="20" y="24" width="180" height="20" rx="4" fill="#94a3b8"/><rect x="20" y="64" width="260" height="90" rx="10" fill="#ffffff"/><rect x="20" y="170" width="260" height="90" rx="10" fill="#ffffff"/><rect x="20" y="330" width="260" height="44" rx="22" fill="#0b63ce"/></svg>',
)}`;
const screens: MockupCardItem[] = [
  {
    id: "home",
    title: "ホーム",
    summary:
      "見出し: 今日の募集\nボタン: 参加する／募集を出す\n入力欄: 科目で探す\n文言: 空きコマに一緒に勉強する人",
    imageUrl: picture,
    liked: "募集が一目で分かる",
  },
  {
    id: "detail",
    title: "募集の詳細",
    summary: "見出し: 線形代数 3 限\nボタン: 参加する",
    imageUrl: picture,
    liked: "",
  },
  {
    id: "code",
    title: "マイページ",
    summary: "見出し: 参加した募集\nボタン: 取り消す",
    imageUrl: null,
    liked: "",
  },
];

const meta = {
  title: "Room/OutcomeMockupView",
  component: OutcomeMockupView,
  args: {
    screens,
    loading: false,
    loadError: null,
    onRetry: fn(),
    importing: false,
    importError: null,
    imported: null,
    stitchPrompt:
      "以下はチームがアイデア出しで決めた内容です。\n\n- 採用したアイデア：空きコマ勉強マッチ\n\nこの案の主な利用場面を試せる、スマートフォン向けの画面のたたき台を作ってください。",
    stitchStatus: null,
    onStitch: fn(),
    onFiles: fn(),
    onCode: fn(),
    onLiked: fn(),
  },
} satisfies Meta<typeof OutcomeMockupView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Stitch から 3 画面を入れ、1 画面に良かったところを書いた。 */
export const Default: Story = {};
/** まだ画面を入れていない。Stitch へ移る入口と、入れる入口だけを出す。 */
export const Empty: Story = { args: { screens: [] } };
export const Importing: Story = { args: { importing: true } };
export const Imported: Story = { args: { imported: 3 } };
export const ImportError: Story = {
  args: {
    importError:
      "zip を読めませんでした。Stitch の Export で書き出した .zip か、画像を入れてください。",
  },
};
export const LoadError: Story = {
  args: { screens: [], loadError: "入れた画面を読み込めませんでした。" },
};
