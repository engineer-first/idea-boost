import {
  EMPTY_FOLLOW_THROUGH_PLAN,
  type FollowThroughPlan,
  type FollowThroughResponse,
  type NextStep,
} from "./outcome-follow-through";
import { emptyPrdResponseFixture } from "./outcome-prd.fixture";

export function nextStepFixture(overrides: Partial<NextStep> = {}): NextStep {
  return {
    id: "8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11",
    owner: "山田",
    action: "同じ学部の 5 人に、最近の空きコマをどう過ごしたか聞く",
    due: "2026-12-07",
    status: "planned",
    ...overrides,
  };
}

export function followThroughPlanFixture(
  overrides: Partial<FollowThroughPlan> = {},
): FollowThroughPlan {
  return {
    steps: [
      nextStepFixture(),
      nextStepFixture({
        id: "4c6f1d2e-8a1b-4c3d-9e7f-0a1b2c3d4e5f",
        owner: "佐藤",
        action: "紙の模型を作って、図書館の前で 3 人に見せる",
        due: null,
        status: "doing",
      }),
    ],
    hypothesis: {
      who: "空きコマを一人で過ごしている 1 年生",
      problem: "一緒に勉強する仲間が見つからない",
      method: "空きコマが同じ人と出会える勉強マッチ",
      alternative: "SNS で知り合いに声をかける",
      difference: "知り合いでなくても、同じ時間に空いている人が分かる",
    },
    testCard: {
      assumption: "1 年生は空きコマに一緒に勉強する相手を探している",
      method: "interview-five",
      measure: "最近、相手が見つからず困った話が出た人数",
      threshold: "5 人中 3 人",
    },
    learning: { observation: "", insight: "", decision: null },
    checkIn: { date: "2026-12-07", spreadTo: "同じ学部の 1 年生" },
    assumptions: {
      items: [
        {
          id: "1f2e3d4c-5b6a-4789-8a0b-1c2d3e4f5a6b",
          text: "1 年生は空きコマに一緒に勉強する相手を探している",
          importance: "high",
          evidence: "weak",
          fromPremortem: null,
        },
        {
          id: "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f",
          text: "1 年生の多くは空きコマを学内で過ごしている",
          importance: "high",
          evidence: "strong",
          fromPremortem: null,
        },
        {
          id: "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
          text: "知らない人と勉強することに抵抗がない",
          importance: null,
          evidence: null,
          fromPremortem: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
        },
      ],
      firstId: "1f2e3d4c-5b6a-4789-8a0b-1c2d3e4f5a6b",
    },
    premortem: [
      {
        id: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
        text: "知らない人と勉強するのが気まずくて、誰も申し込まなかった",
      },
      {
        id: "6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c",
        text: "空きコマが同じ人がほとんどいなかった",
      },
    ],
    experiment: { method: null, draft: "" },
    storyboard: [
      "月曜の 3 限、空きコマ。友達はみんな授業で、図書館に一人でいる",
      "課題を進めたいけれど、一人だと集中が続かない",
      "掲示で勉強マッチを知り、同じ時間が空いている人を探す",
      "同じ学部の 2 年生と、ラウンジで 1 時間だけ一緒に勉強する",
      "分からなかった問題を教えてもらい、課題が終わる",
      "来週の同じ時間も一緒にやる約束をする",
    ],
    ...overrides,
  };
}

export function followThroughResponseFixture(
  overrides: Partial<FollowThroughResponse> = {},
): FollowThroughResponse {
  return {
    expiresAt: 1806000000000,
    revision: 3,
    updatedAt: 1790683000000,
    plan: followThroughPlanFixture(),
    source: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      question: "どうすれば気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマに学び合う仲間と出会える勉強マッチ",
    },
    ...overrides,
  };
}

export function emptyFollowThroughResponseFixture(): FollowThroughResponse {
  return followThroughResponseFixture({
    revision: 0,
    updatedAt: null,
    plan: EMPTY_FOLLOW_THROUGH_PLAN,
  });
}

type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;
/**
 * 成果画面のテストで、成果に添える区画（次の一歩・PRD の下書き・取り込んだ画面）の取得を空の応答で返し、
 * ほかの通信は元のモックへ渡す。
 */
export function withFollowThroughFetch(fetch: FetchLike): FetchLike {
  return (input, init) => {
    const url = String(input);
    if (url.includes("/follow-through"))
      return Promise.resolve(
        Response.json(emptyFollowThroughResponseFixture()),
      );
    if (/\/prd$/.test(url))
      return Promise.resolve(Response.json(emptyPrdResponseFixture()));
    // モックアップの段が読む、成果のグラフ（取り込んだ画面）。
    if (/\/graph$/.test(url))
      return Promise.resolve(
        Response.json({ ...emptyPrdResponseFixture(), cards: [] }),
      );
    return fetch(input, init);
  };
}
