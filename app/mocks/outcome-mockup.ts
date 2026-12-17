import { HttpResponse, http } from "msw";
import {
  GRAPH_ROOT_ID,
  GraphActionSchema,
  type GraphResponse,
} from "@/contracts/outcome-graph";
import { emptyGraphResponseFixture } from "@/contracts/outcome-graph.fixture";

/**
 * 成果のグラフのうち、モックアップの画面を入れる・良かったところを書く・縮小画像を読む操作を、
 * ルームごとの手元の値で再現する。
 */
export function createOutcomeMockupHandlers() {
  const rooms = new Map<string, GraphResponse>();
  const images = new Map<string, { type: string; bytes: Uint8Array }>();
  const latest = (id: string) => rooms.get(id) ?? emptyGraphResponseFixture();
  return [
    http.get("/api/completed-rooms/:id/graph", ({ params }) =>
      HttpResponse.json(latest(String(params.id))),
    ),
    http.get(
      "/api/completed-rooms/:id/graph/mockups/:cardId/image",
      ({ params }) => {
        const image = images.get(String(params.cardId));
        if (!image)
          return HttpResponse.json({ error: "無い" }, { status: 404 });
        return new HttpResponse(image.bytes as BodyInit, {
          headers: { "Content-Type": image.type },
        });
      },
    ),
    http.post("/api/completed-rooms/:id/graph", async ({ params, request }) => {
      const parsed = GraphActionSchema.safeParse(await request.json());
      if (!parsed.success)
        return HttpResponse.json(
          { error: "入力が不正です。" },
          { status: 400 },
        );
      const current = latest(String(params.id));
      const action = parsed.data;
      let next = current;
      if (action.action === "mockup") {
        const id = crypto.randomUUID();
        if (action.image) {
          const [head, body = ""] = action.image.split(",", 2);
          images.set(id, {
            type: head?.slice(5, head.indexOf(";")) ?? "image/jpeg",
            bytes: Uint8Array.from(atob(body), (char) => char.charCodeAt(0)),
          });
        }
        next = {
          ...current,
          cards: [
            ...current.cards,
            {
              id,
              kind: "mockup",
              parents: [GRAPH_ROOT_ID],
              instruction: action.title,
              answer: null,
              x: action.x,
              y: action.y,
              createdAt: Date.now(),
              mine: true,
              mockup: {
                summary: action.summary,
                image: action.image !== null,
                liked: "",
              },
            },
          ],
        };
      } else if (action.action === "liked") {
        next = {
          ...current,
          cards: current.cards.map((card) =>
            card.id === action.cardId && card.mockup
              ? { ...card, mockup: { ...card.mockup, liked: action.liked } }
              : card,
          ),
        };
      } else if (action.action === "edit") {
        // AI の回答は残し、人の直しを添える（実物と同じ形）。
        next = {
          ...current,
          cards: current.cards.map((card) =>
            card.id === action.cardId && card.answer
              ? { ...card, answer: { ...card.answer, edited: action.body } }
              : card,
          ),
        };
      }
      rooms.set(String(params.id), next);
      return HttpResponse.json(next);
    }),
  ];
}
