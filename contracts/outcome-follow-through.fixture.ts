import {
  EMPTY_FOLLOW_THROUGH_PLAN,
  type FollowThroughPlan,
  type FollowThroughResponse,
  type NextStep,
} from "./outcome-follow-through";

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
/** 成果画面のテストで、次の一歩の取得だけを空の応答で返し、ほかの通信は元のモックへ渡す。 */
export function withFollowThroughFetch(fetch: FetchLike): FetchLike {
  return (input, init) =>
    String(input).includes("/follow-through")
      ? Promise.resolve(Response.json(emptyFollowThroughResponseFixture()))
      : fetch(input, init);
}
