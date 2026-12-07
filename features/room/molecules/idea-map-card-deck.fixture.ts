import type { IdeaMapCardDeckNote } from "./idea-map-card-deck";

// スマホ縦の 3-3 のカード送りで見せる付箋の例（stories 用）。
export const ideaMapCardDeckNotes: IdeaMapCardDeckNote[] = [
  {
    id: "card-1",
    color: "yellow",
    content: "学びたいことプロフィール：教えたい・学びたい科目を書いておく",
    feasibility: 60,
    value: 70,
  },
  {
    id: "card-2",
    color: "blue",
    content: "5分だけ質問タイム：授業後に先輩へ聞ける",
    feasibility: 80,
    value: 40,
  },
  {
    id: "card-3",
    color: "pink",
    content: "課題の進め方を相談できる場所",
    feasibility: 20,
    value: 80,
  },
];
