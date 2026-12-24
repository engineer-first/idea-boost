import type { TouchPage } from "./touch-screen";

/** 架空のアイデア「近くの 3 軒だけ出す昼ごはんアプリ」の触れる画面案。 */
export const touchPagesFixture = (): TouchPage[] => [
  {
    id: "s1",
    title: "気分",
    parts: [
      { id: "h1", kind: "heading", text: "今日の気分は？" },
      {
        id: "c1",
        kind: "choice",
        label: "",
        options: [
          { id: "o1", text: "がっつり" },
          { id: "o2", text: "軽め" },
          { id: "o3", text: "あたたかい物" },
        ],
      },
      { id: "f1", kind: "field", label: "一緒に行く人数", placeholder: "3 人" },
      { id: "a1", kind: "action", label: "近くの 3 軒を見る", goTo: "s2" },
    ],
  },
  {
    id: "s2",
    title: "お店",
    parts: [
      { id: "h2", kind: "heading", text: "この中から 1 つ" },
      {
        id: "l1",
        kind: "list",
        goTo: "s3",
        rows: [
          { id: "r1", title: "麺や みなと", note: "歩いて 3 分・すぐ座れる" },
          { id: "r2", title: "定食 こみち", note: "歩いて 5 分・野菜が多い" },
          { id: "r3", title: "カレー 三日月", note: "歩いて 4 分・持ち帰れる" },
        ],
      },
    ],
  },
  {
    id: "s3",
    title: "決まり",
    parts: [
      { id: "h3", kind: "heading", text: "ここに決まり" },
      { id: "p1", kind: "picked", label: "選んだ店", of: "l1" },
      { id: "b1", kind: "body", text: "みんなに見せて、歩き出そう。" },
      { id: "a2", kind: "action", label: "もう一度えらぶ", goTo: "s1" },
    ],
  },
];
