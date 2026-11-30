import { HttpResponse, http } from "msw";
import {
  type FollowThroughResponse,
  FollowThroughUpdateSchema,
} from "@/contracts/outcome-follow-through";
import { emptyFollowThroughResponseFixture } from "@/contracts/outcome-follow-through.fixture";

const SECTION_KEYS = {
  steps: "steps",
  hypothesis: "hypothesis",
  "test-card": "testCard",
  learning: "learning",
  "check-in": "checkIn",
} as const;

/** 次の一歩の読み書きを、ルームごとの手元の値で再現する。版が違えば 409 と最新を返す。 */
export function createOutcomeFollowThroughHandlers() {
  const rooms = new Map<string, FollowThroughResponse>();
  const latest = (id: string) =>
    rooms.get(id) ?? emptyFollowThroughResponseFixture();
  return [
    http.get("/api/completed-rooms/:id/follow-through", ({ params }) =>
      HttpResponse.json(latest(String(params.id))),
    ),
    http.post(
      "/api/completed-rooms/:id/follow-through",
      async ({ params, request }) => {
        const parsed = FollowThroughUpdateSchema.safeParse(
          await request.json(),
        );
        if (!parsed.success)
          return HttpResponse.json(
            { error: "入力が不正です。" },
            { status: 400 },
          );
        const current = latest(String(params.id));
        if (parsed.data.revision !== current.revision)
          return HttpResponse.json(
            {
              error:
                "ほかの参加者が先に保存しました。最新の内容を読み込みました。",
              latest: current,
            },
            { status: 409 },
          );
        const next: FollowThroughResponse = {
          ...current,
          revision: current.revision + 1,
          updatedAt: Date.now(),
          plan: {
            ...current.plan,
            [SECTION_KEYS[parsed.data.section]]: parsed.data.value,
          },
        };
        rooms.set(String(params.id), next);
        return HttpResponse.json(next);
      },
    ),
  ];
}
export const outcomeFollowThroughHandlers =
  createOutcomeFollowThroughHandlers();
