import {
  CARD_CONTEXT_MAX,
  GRAPH_CARDS_MAX,
  GRAPH_ROOT_ID,
  type GraphAction,
  type GraphCard,
  type GraphCardContext,
  GraphCardKindSchema,
  type GraphContextItem,
  GraphContextSchema,
  type GraphCreateCard,
  type GraphCreateMockup,
  type GraphPathStep,
  type GraphResponse,
} from "../../contracts/outcome-graph";
import type { PrdSource } from "../../contracts/outcome-prd";
import type { CompletedRoomStorage } from "./completed-rooms";

type Row = {
  id: string;
  seq: number;
  kind: string;
  parents_json: string;
  instruction: string;
  requested_by: string;
  answer: string | null;
  /** 人が直した回答。行が無ければ null。 */
  edited: string | null;
  edited_at: number | null;
  answer_model: string | null;
  answered_by: string | null;
  answered_at: number | null;
  x: number;
  y: number;
  created_at: number;
  /** モックアップの画面のカードなら、その行の card_id。 */
  mockup_id: string | null;
  summary: string | null;
  liked: string | null;
  has_image: number | null;
  anchors_json: string | null;
};
type Viewer = NonNullable<ReturnType<CompletedRoomStorage["viewer"]>>;

export type GraphActionResult =
  | { kind: "ok"; value: GraphResponse }
  | { kind: "invalid"; error: string }
  | { kind: "full"; error: string }
  | { kind: "conflict"; latest: GraphResponse }
  | { kind: "missing" };
export type GraphAnswerResult =
  | { kind: "answered"; card: GraphCard }
  | { kind: "already"; card: GraphCard }
  | { kind: "invalid"; error: string }
  | { kind: "forbidden" }
  | { kind: "missing" };

const SELECT =
  "SELECT c.id,c.seq,c.kind,c.parents_json,c.instruction,c.requested_by,a.body AS answer,e.body AS edited,e.edited_at,a.model AS answer_model,a.answered_by,a.answered_at,c.x,c.y,c.created_at,m.card_id AS mockup_id,m.summary,m.liked,(m.image IS NOT NULL) AS has_image,g.keys_json AS anchors_json FROM outcome_graph_cards c LEFT JOIN outcome_graph_answers a ON a.card_id=c.id LEFT JOIN outcome_graph_answer_edits e ON e.card_id=c.id LEFT JOIN outcome_graph_mockups m ON m.card_id=c.id LEFT JOIN outcome_graph_anchors g ON g.card_id=c.id";

export const GRAPH_FULL_ERROR = `カードは 1 つの成果に ${GRAPH_CARDS_MAX} 枚までです。`;

function source(viewer: Viewer): PrdSource {
  const content = (phase: number) =>
    viewer.decisions.find((decision) => decision.phase === phase)?.content ??
    "";
  return { issue: content(1), question: content(2), idea: content(3) };
}
/** DB では note として置き、画面の行があるカードを mockup として返す。 */
function kindOf(row: Row) {
  return row.mockup_id !== null
    ? "mockup"
    : GraphCardKindSchema.parse(row.kind);
}
/** AI に渡す経路では、画面の名前・要約・良かったところを 1 つの文にする。 */
function instructionOf(row: Row): string {
  if (row.mockup_id === null) return row.instruction;
  return [
    `画面案（モックアップ）の画面「${row.instruction}」`,
    row.summary ? `画面の要約: ${row.summary}` : null,
    row.liked ? `良かったところ: ${row.liked}` : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}
function decodeImage(dataUrl: string): { type: string; bytes: Uint8Array } {
  const [head, body = ""] = dataUrl.split(",", 2);
  const type = head?.slice("data:".length, head.indexOf(";")) ?? "";
  return { type, bytes: Uint8Array.from(atob(body), (c) => c.charCodeAt(0)) };
}
function parentsOf(row: Row): string[] {
  return JSON.parse(row.parents_json) as string[];
}

/**
 * 完了ルームの、PRD を組み立てるグラフ。RoomDO の SQLite だけに置き、D1 へは写さない。
 * 回答の入ったカードは書き換えず（人の直しは別の表に持つ）、カードは消さない。成果の期限で CompletedRoomStorage.expire が表ごと消す。
 */
export class OutcomeGraphStorage {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly completed: Pick<CompletedRoomStorage, "viewer">,
  ) {}
  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }
  private rows(): Row[] {
    return this.sql.exec<Row>(`${SELECT} ORDER BY c.seq`).toArray();
  }
  private row(cardId: string): Row | null {
    return (
      this.sql.exec<Row>(`${SELECT} WHERE c.id=?`, cardId).toArray()[0] ?? null
    );
  }
  /** ほかの人の ID は返さず、自分のものかだけを返す。 */
  private card(row: Row, userId: string): GraphCard {
    return {
      id: row.id,
      kind: kindOf(row),
      parents: parentsOf(row),
      instruction: row.instruction,
      answer:
        row.answer !== null && row.answered_at !== null
          ? {
              body: row.answer,
              model: row.answer_model,
              answeredAt: row.answered_at,
              mine: row.answered_by === userId,
              ...(row.edited !== null && row.edited_at !== null
                ? { edited: row.edited, editedAt: row.edited_at }
                : {}),
            }
          : null,
      x: row.x,
      y: row.y,
      createdAt: row.created_at,
      mine: row.requested_by === userId,
      ...(row.anchors_json !== null
        ? { anchors: JSON.parse(row.anchors_json) as string[] }
        : {}),
      ...(row.mockup_id !== null
        ? {
            mockup: {
              summary: row.summary ?? "",
              image: Boolean(row.has_image),
              liked: row.liked ?? "",
            },
          }
        : {}),
    };
  }
  private respond(viewer: Viewer, userId: string): GraphResponse {
    return {
      expiresAt: viewer.expiresAt,
      source: source(viewer),
      cards: this.rows().map((row) => this.card(row, userId)),
    };
  }
  get(userId: string): GraphResponse | null {
    const viewer = this.completed.viewer(userId);
    return viewer ? this.respond(viewer, userId) : null;
  }
  /** 人の操作（置く・動かす）。閲覧者でなければ null。 */
  act(userId: string, action: GraphAction): GraphActionResult | null {
    const viewer = this.completed.viewer(userId);
    if (!viewer) return null;
    if (action.action === "move") {
      if (!this.row(action.cardId)) return { kind: "missing" };
      this.sql.exec(
        "UPDATE outcome_graph_cards SET x=?,y=? WHERE id=?",
        action.x,
        action.y,
        action.cardId,
      );
      return { kind: "ok", value: this.respond(viewer, userId) };
    }
    if (action.action === "liked") {
      const row = this.row(action.cardId);
      if (!row) return { kind: "missing" };
      if (row.mockup_id === null)
        return {
          kind: "invalid",
          error: "良かったところは画面案の画面にだけ書けます。",
        };
      this.sql.exec(
        "UPDATE outcome_graph_mockups SET liked=? WHERE card_id=?",
        action.liked,
        action.cardId,
      );
      return { kind: "ok", value: this.respond(viewer, userId) };
    }
    if (action.action === "edit") {
      const row = this.row(action.cardId);
      if (!row) return { kind: "missing" };
      if (row.answer === null || kindOf(row) !== "prompt")
        return {
          kind: "invalid",
          error: "直せるのは、回答の入った AI のカードだけです。",
        };
      // 半分だけの文字は保存すると別の字になるので、先にそろえてから保存した文と比べる。
      const body = action.body.toWellFormed();
      if (body === row.edited)
        return { kind: "ok", value: this.respond(viewer, userId) };
      // 直し始めた後にほかの人が直していたら、黙って差し替えずに今の文を返す。
      if (
        action.seenEditedAt !== undefined &&
        action.seenEditedAt !== row.edited_at
      )
        return { kind: "conflict", latest: this.respond(viewer, userId) };
      // AI の回答は書き換えず、人の直しを別の表に持つ。もう一度直すと差し替える。
      this.sql.exec(
        "INSERT INTO outcome_graph_answer_edits(card_id,body,edited_at) VALUES(?,?,?) ON CONFLICT(card_id) DO UPDATE SET body=excluded.body,edited_at=excluded.edited_at",
        action.cardId,
        body,
        // 同じミリ秒に 2 回直しても、見ていた文を取り違えない。
        Math.max(Date.now(), (row.edited_at ?? 0) + 1),
      );
      return { kind: "ok", value: this.respond(viewer, userId) };
    }
    if (action.action === "mockup") {
      const full = this.full();
      if (full) return full;
      this.placeMockup(userId, action);
      return { kind: "ok", value: this.respond(viewer, userId) };
    }
    const problem = this.checkParents(action);
    if (problem) return { kind: "invalid", error: problem };
    const full = this.full();
    if (full) return full;
    const id = crypto.randomUUID();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "INSERT INTO outcome_graph_cards(id,seq,kind,parents_json,instruction,requested_by,x,y,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        this.nextSeq(),
        action.kind,
        JSON.stringify(action.parents),
        action.instruction,
        userId,
        action.x,
        action.y,
        Date.now(),
      );
      // 選んで添えた物は別の表に持ち、盤面に返すカードには載せない。
      if (action.context && action.context.length > 0)
        this.sql.exec(
          "INSERT INTO outcome_graph_contexts(card_id,items_json) VALUES(?,?)",
          id,
          JSON.stringify(action.context),
        );
      // 選んだ盤面の物の鍵は、線を出すために全員に返す（中身は持たない）。
      if (action.anchors && action.anchors.length > 0)
        this.sql.exec(
          "INSERT INTO outcome_graph_anchors(card_id,keys_json) VALUES(?,?)",
          id,
          JSON.stringify(action.anchors),
        );
    });
    return { kind: "ok", value: this.respond(viewer, userId) };
  }
  private counts() {
    return this.sql
      .exec<{ count: number; seq: number | null }>(
        "SELECT COUNT(*) AS count, MAX(seq) AS seq FROM outcome_graph_cards",
      )
      .toArray()[0];
  }
  private nextSeq(): number {
    return (this.counts()?.seq ?? 0) + 1;
  }
  private full(): GraphActionResult | null {
    return (this.counts()?.count ?? 0) >= GRAPH_CARDS_MAX
      ? { kind: "full", error: GRAPH_FULL_ERROR }
      : null;
  }
  /** 画面のカードは根につなぐ文脈（note）として置き、要約と縮小画像を別の表に持つ。 */
  private placeMockup(userId: string, action: GraphCreateMockup): void {
    const id = crypto.randomUUID();
    const image = action.image ? decodeImage(action.image) : null;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "INSERT INTO outcome_graph_cards(id,seq,kind,parents_json,instruction,requested_by,x,y,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        this.nextSeq(),
        "note",
        JSON.stringify([GRAPH_ROOT_ID]),
        action.title,
        userId,
        action.x,
        action.y,
        Date.now(),
      );
      this.sql.exec(
        "INSERT INTO outcome_graph_mockups(card_id,summary,image_type,image,liked) VALUES(?,?,?,?,'')",
        id,
        action.summary,
        image?.type ?? null,
        image?.bytes ?? null,
      );
    });
  }
  /** 画面の縮小画像。閲覧者でなければ null、画像が無ければ undefined。 */
  mockupImage(
    userId: string,
    cardId: string,
  ): { type: string; bytes: ArrayBuffer } | null | undefined {
    if (!this.completed.viewer(userId)) return null;
    const row = this.sql
      .exec<{ image_type: string | null; image: ArrayBuffer | null }>(
        "SELECT image_type,image FROM outcome_graph_mockups WHERE card_id=?",
        cardId,
      )
      .toArray()[0];
    if (!row?.image || !row.image_type) return undefined;
    return { type: row.image_type, bytes: row.image };
  }
  /** 親は根か、置いてあるカード。回答のまだ無い指示にはつなげない（経路が欠けるため）。 */
  private checkParents(action: GraphCreateCard): string | null {
    if (new Set(action.parents).size !== action.parents.length)
      return "同じカードを 2 回つなげません。";
    for (const parent of action.parents) {
      if (parent === GRAPH_ROOT_ID) continue;
      const row = this.row(parent);
      if (!row) return "つなぐカードが見つかりません。";
      if (row.kind === "prompt" && row.answer === null)
        return "回答のまだ無いカードにはつなげません。";
    }
    return null;
  }
  /**
   * 指示のカードに、本人がつないだ AI の回答を入れる。入れられるのは 1 度だけで、後から書き換えない。
   * 答えられるのはカードを置いた人の AI だけ（ほかの閲覧者が先回りして固定しないように）。閲覧者でなければ null。
   */
  answer(
    userId: string,
    cardId: string,
    body: string,
    model: string | null,
  ): GraphAnswerResult | null {
    if (!this.completed.viewer(userId)) return null;
    const row = this.row(cardId);
    if (!row) return { kind: "missing" };
    if (row.kind !== "prompt")
      return { kind: "invalid", error: "文脈のカードには回答を入れません。" };
    if (row.answer !== null)
      return { kind: "already", card: this.card(row, userId) };
    if (row.requested_by !== userId) return { kind: "forbidden" };
    this.sql.exec(
      "INSERT INTO outcome_graph_answers(card_id,body,model,answered_by,answered_at) VALUES(?,?,?,?,?)",
      cardId,
      body,
      model,
      userId,
      Date.now(),
    );
    const saved = this.row(cardId);
    if (!saved) return { kind: "missing" };
    return { kind: "answered", card: this.card(saved, userId) };
  }
  /** 本人の AI が今このカードに答えられるか（open）と、アイデアを選んで頼んだカードか。閲覧者でなければ null。 */
  ask(
    userId: string,
    cardId: string,
  ): { open: boolean; fromIdea: boolean } | null {
    if (!this.completed.viewer(userId)) return null;
    const row = this.row(cardId);
    if (!row) return null;
    const anchors = JSON.parse(row.anchors_json ?? "[]") as string[];
    return {
      open:
        row.kind === "prompt" &&
        row.answer === null &&
        row.requested_by === userId,
      fromIdea: anchors.includes("decision:3"),
    };
  }
  /** 自分が置き、回答を待っている指示のカード。古い順に返す。 */
  waiting(userId: string): GraphCard[] | null {
    if (!this.completed.viewer(userId)) return null;
    return this.rows()
      .filter(
        (row) =>
          row.kind === "prompt" &&
          row.answer === null &&
          row.requested_by === userId,
      )
      .map((row) => this.card(row, userId));
  }
  /**
   * AI に渡す文脈。選んだカードの祖先を置いた順に 1 回ずつ並べる（根の決めた内容は RoomDO が足す）。
   * 上限を超えたら古い祖先から外す。閲覧者でなければ null、カードが無ければ undefined。
   */
  context(
    userId: string,
    cardId: string,
  ): Omit<GraphCardContext, "outcome"> | null | undefined {
    const viewer = this.completed.viewer(userId);
    if (!viewer) return null;
    const rows = this.rows();
    const byId = new Map(rows.map((row) => [row.id, row]));
    const target = byId.get(cardId);
    if (!target) return undefined;
    const ancestors = new Set<string>();
    const queue = parentsOf(target);
    while (queue.length > 0) {
      const id = queue.pop();
      if (!id || id === GRAPH_ROOT_ID || ancestors.has(id)) continue;
      const row = byId.get(id);
      if (!row) continue;
      ancestors.add(id);
      queue.push(...parentsOf(row));
    }
    const steps: GraphPathStep[] = rows
      .filter((row) => ancestors.has(row.id))
      .map((row) => ({
        id: row.id,
        kind: kindOf(row),
        instruction: instructionOf(row),
        // 人が直した回答があれば、AI にはそちらを渡す。
        answer: row.edited ?? row.answer,
      }));
    const sizeOf = (step: GraphPathStep) =>
      step.instruction.length + (step.answer?.length ?? 0);
    let size = steps.reduce((sum, step) => sum + sizeOf(step), 0);
    let omitted = 0;
    while (size > CARD_CONTEXT_MAX && omitted < steps.length) {
      size -= sizeOf(steps[omitted] as GraphPathStep);
      omitted += 1;
    }
    // 選んで添えた物は、置いた本人の AI にだけ渡す（続きのキャンバスの中身を、ほかの閲覧者へ広げない）。
    const context =
      target.requested_by === userId ? this.contextItems(target.id) : null;
    return {
      path: steps.slice(omitted),
      omitted,
      card: {
        id: target.id,
        instruction: instructionOf(target),
        answer: target.edited ?? target.answer,
        merged: parentsOf(target).length > 1,
        ...(context ? { context } : {}),
      },
    };
  }
  private contextItems(cardId: string): GraphContextItem[] | null {
    const row = this.sql
      .exec<{ items_json: string }>(
        "SELECT items_json FROM outcome_graph_contexts WHERE card_id=?",
        cardId,
      )
      .toArray()[0];
    if (!row) return null;
    const parsed = GraphContextSchema.safeParse(JSON.parse(row.items_json));
    return parsed.success ? parsed.data : null;
  }
}
