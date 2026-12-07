import { HttpResponse, http } from "msw";
import { type PrdResponse, PrdUpdateSchema } from "@/contracts/outcome-prd";
import { emptyPrdResponseFixture } from "@/contracts/outcome-prd.fixture";

/** PRD の下書きの読み書きを、ルームごとの手元の値で再現する。節の版が違えば 409 と最新を返す。 */
export function createOutcomePrdHandlers() {
  const rooms = new Map<string, PrdResponse>();
  const latest = (id: string) => rooms.get(id) ?? emptyPrdResponseFixture();
  return [
    http.get("/api/completed-rooms/:id/prd", ({ params }) =>
      HttpResponse.json(latest(String(params.id))),
    ),
    http.post("/api/completed-rooms/:id/prd", async ({ params, request }) => {
      const parsed = PrdUpdateSchema.safeParse(await request.json());
      if (!parsed.success)
        return HttpResponse.json(
          { error: "入力が不正です。" },
          { status: 400 },
        );
      const current = latest(String(params.id));
      const section = current.sections.find(
        (item) => item.key === parsed.data.section,
      );
      if (section?.revision !== parsed.data.revision)
        return HttpResponse.json(
          {
            error:
              "ほかの人が先にこの節を保存しました。最新の内容を読み込みました。",
            latest: current,
          },
          { status: 409 },
        );
      const next: PrdResponse = {
        ...current,
        sections: current.sections.map((item) =>
          item.key === parsed.data.section
            ? {
                ...item,
                body: parsed.data.body,
                revision: item.revision + 1,
                updatedAt: Date.now(),
                author: "person",
              }
            : item,
        ),
      };
      rooms.set(String(params.id), next);
      return HttpResponse.json(next);
    }),
  ];
}
export const outcomePrdHandlers = createOutcomePrdHandlers();
