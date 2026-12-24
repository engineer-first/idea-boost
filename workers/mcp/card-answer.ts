import type {
  GraphCard,
  GraphCardContext,
} from "../../contracts/outcome-graph";
import {
  parseTouchScreen,
  TOUCH_SCREEN_GUIDE,
  type TouchPage,
} from "../../contracts/touch-screen";
import type { ApiWorkerEnv } from "../api-worker";
import { namedDurableObject } from "../lib/durable-object-location";
import { isCreationPublished } from "../lib/room-creation";
import { continuationFor } from "./continuation-origin";

/**
 * グラフのカードを AI に読ませ、答えを入れる（ADR 0075）。MCP の get_card_context / submit_card_answer と、
 * 待ち受けの依頼（kind: card）が同じ道を通る。アイデアから頼んだカードには、触れる画面案を添えられる。
 */
export const CARD_NOT_FOUND =
  "カードが見つかりません。成果の期限が過ぎたか、閲覧できない成果です。";
/** 崩れた画面を直させる回数。超えたら文章の答えだけを入れる。 */
const SCREEN_TRIES_MAX = 2;
/** 経路の祖先のうち、今の画面の中身まで渡す数（近い順）。 */
const PATH_SCREENS_MAX = 4;

const SCREEN_NOTE = `${TOUCH_SCREEN_GUIDE} この指示にはアイデアが選ばれているので、画面で答えられる頼みなら screen を付けてください。answer には、画面が出せないときにも読めるよう、同じ内容を短い文章で入れます。理由・調べもの・比較など、画面に向かない頼みなら screen を省いて文章だけで答えてください。`;

export type CardContext = GraphCardContext & { screenGuide?: string };

/** カードの経路。画面案のある祖先は、AI の最初の返事でなく、人が直した今の画面を渡す。閲覧できなければ null。 */
export async function cardContextFor(
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  cardId: string,
): Promise<CardContext | null> {
  if (!(await isCreationPublished(env.DB, roomId))) return null;
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  const context = await stub.getGraphCardContext(userId, cardId);
  if (!context) return null;
  const origin = await continuationFor(env, userId, roomId);
  if (!origin) return context;
  const screens = await origin.continuation.getTouchScreensForAi(
    userId,
    roomId,
    [...context.path.slice(-PATH_SCREENS_MAX).map((step) => step.id), cardId],
  );
  // 続きのルームの中の人でなければ、画面案があることも伝えない。
  if (!screens) return context;
  const withScreen = <T extends { id: string; answer: string | null }>(
    step: T,
  ): T => {
    const screen = screens[step.id];
    return screen
      ? {
          ...step,
          answer: `触れる画面案（みんなで直した今の中身）：${screen}`,
        }
      : step;
  };
  const ask = await stub.getGraphCardAsk(userId, cardId);
  return {
    ...context,
    path: context.path.map(withScreen),
    card: withScreen(context.card),
    ...(ask?.open && ask.fromIdea ? { screenGuide: SCREEN_NOTE } : {}),
  };
}

export type CardAnswerResult =
  | { kind: "answered"; card: GraphCard; screen: boolean }
  /** 画面が崩れている・付いていない。直して（省いて）もう一度送れば入る。 */
  | { kind: "retry"; message: string }
  | { kind: "failed"; message: string; card?: GraphCard };

export async function answerCard(
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  input: { cardId: string; answer: string; model?: string; screen?: unknown },
): Promise<CardAnswerResult> {
  const { cardId } = input;
  const missing = { kind: "failed", message: CARD_NOT_FOUND } as const;
  if (!(await isCreationPublished(env.DB, roomId))) return missing;
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  const ask = await stub.getGraphCardAsk(userId, cardId);
  const origin = await continuationFor(env, userId, roomId);
  let pages: TouchPage[] | null = null;
  if (ask?.fromIdea && origin) {
    const parsed =
      input.screen === undefined || input.screen === null
        ? null
        : parseTouchScreen(input.screen);
    if (parsed?.ok) pages = parsed.pages;
    else if (ask.open) {
      const tries = await origin.continuation.countTouchTry(
        userId,
        roomId,
        cardId,
      );
      if (tries !== null && parsed && tries <= SCREEN_TRIES_MAX)
        return {
          kind: "retry",
          message: `screen が崩れているので、まだ何も入れていません。次を直して、同じ answer と一緒に送り直してください。\n- ${parsed.issues.join("\n- ")}\n\n${TOUCH_SCREEN_GUIDE}`,
        };
      if (tries !== null && !parsed && tries <= 1)
        return {
          kind: "retry",
          message: `まだ何も入れていません。${SCREEN_NOTE} 画面に向かない頼みなら、そのままもう一度送ってください。`,
        };
    }
  }
  const result = await stub.answerGraphCard(
    userId,
    cardId,
    input.answer,
    input.model ?? null,
  );
  if (result?.kind !== "answered") {
    // 答えは入ったのに画面を届ける前に止まっていたら、開いたままの依頼の分だけ続きをやり直す。
    if (
      result?.kind === "already" &&
      result.card.mine &&
      pages &&
      (await origin?.continuation.isCardRequestOpen(userId, roomId, cardId))
    ) {
      const placed = await origin?.continuation.cardAnswered(
        userId,
        roomId,
        cardId,
        pages,
      );
      if (placed?.screen)
        return { kind: "answered", card: result.card, screen: true };
    }
    // もう答えられないカードの依頼を、待ち受けに渡し続けない。
    await origin?.continuation.settleCardRequest(
      userId,
      roomId,
      cardId,
      result?.kind === "already" ? "answered" : "canceled",
    );
    if (!result || result.kind === "missing") return missing;
    if (result.kind === "invalid")
      return { kind: "failed", message: result.error };
    if (result.kind === "forbidden")
      return {
        kind: "failed",
        message:
          "このカードは、置いた人の AI だけが答えられます。同じ親から自分のカードを置いてもらい、そのカードに答えてください。",
      };
    return {
      kind: "failed",
      message:
        "このカードにはもう回答が入っています。回答は書き換えられません。別の答えを出すときは、利用者に同じ親から新しいカードを置いてもらってください。",
      card: result.card,
    };
  }
  const placed = await origin?.continuation.cardAnswered(
    userId,
    roomId,
    cardId,
    pages,
  );
  return {
    kind: "answered",
    card: result.card,
    screen: Boolean(placed?.screen),
  };
}
