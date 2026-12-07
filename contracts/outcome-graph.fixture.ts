import {
  GRAPH_ROOT_ID,
  type GraphCard,
  type GraphResponse,
} from "./outcome-graph";
import { emptyPrdResponseFixture } from "./outcome-prd.fixture";

export const GRAPH_FIXTURE_IDS = {
  pain: "a1000000-0000-4000-8000-000000000001",
  mvpOne: "a1000000-0000-4000-8000-000000000002",
  mvpThree: "a1000000-0000-4000-8000-000000000003",
  mockup: "a1000000-0000-4000-8000-000000000004",
  merge: "a1000000-0000-4000-8000-000000000005",
} as const;

const at = Date.UTC(2026, 11, 7, 3);

/** まだカードの無いグラフ。 */
export function emptyGraphResponseFixture(): GraphResponse {
  const { expiresAt, source } = emptyPrdResponseFixture();
  return { expiresAt, source, cards: [] };
}

function card(overrides: Partial<GraphCard> & Pick<GraphCard, "id">) {
  return {
    kind: "prompt",
    parents: [GRAPH_ROOT_ID],
    instruction: "",
    answer: null,
    x: 0,
    y: 0,
    createdAt: at,
    mine: true,
    ...overrides,
  } satisfies GraphCard;
}

/** 困りごとから 2 つの MVP に分かれ、文脈のカードと合わせて合流させ、合流のカードが回答を待っているグラフ。 */
export function graphResponseFixture(): GraphResponse {
  const ids = GRAPH_FIXTURE_IDS;
  return {
    ...emptyGraphResponseFixture(),
    cards: [
      card({
        id: ids.pain,
        instruction: "誰の、どんな困りごとかを 3 行で",
        answer: {
          body: "1・2 年生。空きコマに一人で過ごしがち。\n相手を探す手間がかかる。\n知らない人に声をかけるのは気まずい。",
          model: "claude-opus-5-5",
          answeredAt: at,
          mine: true,
        },
        x: 360,
        y: 0,
      }),
      card({
        id: ids.mvpOne,
        parents: [ids.pain],
        instruction: "MVP を 1 画面に絞ると？",
        answer: {
          body: "募集一覧だけ。参加はワンタップで、詳細やチャットは作らない。",
          model: null,
          answeredAt: at,
          mine: false,
        },
        x: 720,
        y: -120,
        mine: false,
      }),
      card({
        id: ids.mvpThree,
        parents: [ids.pain],
        instruction: "MVP を 3 画面で作ると？",
        answer: {
          body: "一覧・詳細・チャットの 3 画面。モックの 2 画面をそのまま使う。",
          model: "claude-opus-5-5",
          answeredAt: at,
          mine: true,
        },
        x: 720,
        y: 120,
      }),
      card({
        id: ids.mockup,
        kind: "note",
        instruction: "モックで良かったところ：募集にワンタップで参加できる",
        x: 360,
        y: 260,
        mine: false,
      }),
      card({
        id: ids.merge,
        parents: [ids.mvpOne, ids.mvpThree, ids.mockup],
        instruction: "2 案を比べて PRD の骨子に",
        x: 1080,
        y: 60,
      }),
    ],
  };
}

export const MOCKUP_FIXTURE_IDS = {
  home: "b1000000-0000-4000-8000-000000000001",
  detail: "b1000000-0000-4000-8000-000000000002",
} as const;

/** Stitch から 2 画面を取り込み、1 画面に「どこが良かったか」を書いたグラフ。 */
export function mockupGraphResponseFixture(): GraphResponse {
  return {
    ...emptyGraphResponseFixture(),
    cards: [
      card({
        id: MOCKUP_FIXTURE_IDS.home,
        kind: "mockup",
        instruction: "ホーム",
        x: -420,
        y: 0,
        mockup: {
          summary:
            "見出し: 今日の募集\nボタン: 参加する／募集を出す\n入力欄: 科目で探す",
          image: true,
          liked: "募集が一目で分かる",
        },
      }),
      card({
        id: MOCKUP_FIXTURE_IDS.detail,
        kind: "mockup",
        instruction: "募集の詳細",
        x: -420,
        y: 200,
        mine: false,
        mockup: {
          summary: "見出し: 線形代数／ボタン: 参加する",
          image: false,
          liked: "",
        },
      }),
    ],
  };
}
