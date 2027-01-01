// 触れる画面案と、本人の AI のやり取り（ADR 0075）。続きのルームの側の RoomDO が使う。
// どの操作も、この成果の続きの、今の中の人だけが使える（最初の mayServe が見る）。
import {
  type TouchPage,
  type TouchPart,
  toTouchWire,
} from "../../contracts/touch-screen";
import type { AiRequestService } from "./ai-requests";
import type { RoomBroadcaster } from "./broadcast";
import type { CardRequestStore } from "./card-requests";
import { isMember } from "./members";
import { getPhase } from "./phase-store";
import { applyAiEdit } from "./touch-ai-edit";
import {
  createTouchScreen,
  readTouchScreen,
  saveTouchPages,
} from "./touch-screens";

/** 選んだ部品 1 つの直しと、その後ろに足す部品。 */
export type TouchEditAnswer = {
  reply: string;
  part: TouchPart | null;
  add: TouchPart[];
};

type TouchScreenAiScope = {
  storage: DurableObjectStorage;
  broadcaster: RoomBroadcaster;
  aiRequests: AiRequestService;
};

export class TouchScreenAi {
  /** カード・依頼ごとの、崩れた画面を送り直させた回数。 */
  private readonly tries = new Map<string, number>();

  constructor(private readonly scope: TouchScreenAiScope) {}

  private get sql(): SqlStorage {
    return this.scope.storage.sql;
  }

  /** 本人の AI に渡す、カードごとの今の画面（JSON の文字列）。画面案の無いカードは入れない。 */
  screens(
    userId: string,
    originRoomId: string,
    cardIds: string[],
  ): Record<string, string> | null {
    if (!this.scope.aiRequests.mayServe(userId, originRoomId)) return null;
    return Object.fromEntries(
      cardIds.flatMap((cardId) => {
        const screen = readTouchScreen(this.sql, cardId);
        return screen
          ? [[cardId, JSON.stringify(toTouchWire(screen.pages))]]
          : [];
      }),
    );
  }

  /** 崩れた画面を送り直させた回数を数える。DO が入れ替わると 0 に戻るが、直す機会が増えるだけ。 */
  countTry(userId: string, originRoomId: string, key: string): number | null {
    if (!this.scope.aiRequests.mayServe(userId, originRoomId)) return null;
    const tries = (this.tries.get(key) ?? 0) + 1;
    this.tries.set(key, tries);
    return tries;
  }

  /** カードに答えが入った。添えた画面があれば作り、在籍者に知らせ、本人の依頼を片付ける。 */
  cardAnswered(
    userId: string,
    originRoomId: string,
    cardId: string,
    pages: TouchPage[] | null,
  ): { screen: boolean } | null {
    if (!this.scope.aiRequests.mayServe(userId, originRoomId)) return null;
    this.tries.delete(cardId);
    const screen = pages ? createTouchScreen(this.sql, cardId, pages) : null;
    const canView = (viewerId: string) => isMember(this.sql, viewerId);
    if (screen)
      this.scope.broadcaster.broadcastGroup(
        { type: "touch-screen:updated", screen },
        canView,
      );
    this.scope.broadcaster.broadcastGroup(
      { type: "outcome-graph:changed" },
      canView,
    );
    this.scope.aiRequests.cards.settleCard(userId, cardId, "answered");
    return { screen: screen !== null };
  }

  /** もう答えられないカードの、開いたままの依頼を片付ける。答えが入っていれば「答えた」、無ければ「やめた」。 */
  settleCard(
    userId: string,
    originRoomId: string,
    cardId: string,
    status: "answered" | "canceled",
  ): void {
    if (this.scope.aiRequests.mayServe(userId, originRoomId))
      this.scope.aiRequests.cards.settleCard(userId, cardId, status);
  }

  /** 答えは元の成果に入ったのに、cardAnswered が届く前に止まった依頼か。 */
  isCardOpen(userId: string, originRoomId: string, cardId: string): boolean {
    return (
      this.scope.aiRequests.mayServe(userId, originRoomId) &&
      this.scope.aiRequests.cards.isOpen(userId, { kind: "card", cardId })
    );
  }

  working(
    userId: string,
    originRoomId: string,
    requestId: string,
  ): ReturnType<CardRequestStore["working"]> {
    return this.scope.aiRequests.mayServe(userId, originRoomId)
      ? this.scope.aiRequests.cards.working(userId, requestId)
      : "missing";
  }

  /** 選んだ部品の直しを、今の画面に部品 1 つずつ当てる。待つ間に人が書いた文は残す。当てた操作の数を返す。 */
  finishEdit(
    userId: string,
    originRoomId: string,
    requestId: string,
    answer: TouchEditAnswer,
  ): { applied: number } | "missing" | "already" {
    if (!this.scope.aiRequests.mayServe(userId, originRoomId)) return "missing";
    const { cards } = this.scope.aiRequests;
    const working = cards.working(userId, requestId);
    if (typeof working === "string") return working;
    this.tries.delete(requestId);
    const { cardId } = working.request;
    // 盤面が決定の工程へ進んでいれば、直しは入れずに依頼だけ終える。
    const screen =
      getPhase(this.sql).kind === "free"
        ? readTouchScreen(this.sql, cardId)
        : null;
    const edited =
      screen && working.base
        ? applyAiEdit(
            screen.pages,
            working.base,
            answer.part,
            answer.add,
            this.scope.broadcaster
              .touchWritings()
              .filter((writing) => writing.cardId === cardId)
              .map((writing) => writing.key),
          )
        : null;
    const undo = edited?.undo ?? [];
    const saved = this.scope.storage.transactionSync(() => {
      cards.finish(userId, requestId, answer.reply, undo);
      return screen && edited && undo.length > 0
        ? saveTouchPages(this.sql, screen, edited.pages)
        : null;
    });
    // 保存できてから、在籍者に画面を、本人に取り消す操作を届ける。
    if (saved)
      this.scope.broadcaster.broadcastGroup(
        { type: "touch-screen:updated", screen: saved },
        (viewerId) => isMember(this.sql, viewerId),
      );
    cards.send(userId);
    return { applied: undo.length };
  }

  /** この画面案から前に企画書へ入れた文。画面案が無い・使えない人なら null。 */
  prdText(
    userId: string,
    originRoomId: string,
    cardId: string,
  ): { text: string | null } | null {
    if (!this.scope.aiRequests.mayServe(userId, originRoomId)) return null;
    const row = this.sql
      .exec<{ prd_text: string | null }>(
        "SELECT prd_text FROM touch_screens WHERE card_id=?",
        cardId,
      )
      .toArray()[0];
    return row ? { text: row.prd_text } : null;
  }

  rememberPrdText(
    userId: string,
    originRoomId: string,
    cardId: string,
    text: string,
  ): void {
    if (this.scope.aiRequests.mayServe(userId, originRoomId))
      this.sql.exec(
        "UPDATE touch_screens SET prd_text=? WHERE card_id=?",
        text,
        cardId,
      );
  }
}
