import { describe, expect, it, vi } from "vitest";
import { GRAPH_ROOT_ID } from "@/contracts/outcome-graph";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import { graphComposerMode } from "./graph-composer-mode";

const cards = graphResponseFixture().cards;
const byId = new Map(cards.map((card) => [card.id, card]));
const runUrl = (cardId: string) => `run:${cardId}`;

describe("graphComposerMode", () => {
  it("自分の回答待ちの指示は、ログインしていれば自分の Claude で実行する入口を出す", () => {
    expect(
      graphComposerMode({
        selected: [ids.merge],
        byId,
        signedIn: true,
        runUrl,
      }),
    ).toEqual({ kind: "run", url: `run:${ids.merge}` });
  });

  it("自分の AI が待ち受けていれば、その場で頼む入口を出し、頼んだ後は答えを待つ。待ち受けが止まっても、受け取られていない依頼はやめられる", () => {
    const ask = vi.fn();
    const onCancel = vi.fn();
    const mode = (listening: boolean, asked: boolean) =>
      graphComposerMode({
        selected: [ids.merge],
        byId,
        signedIn: true,
        runUrl,
        listening: listening ? { ask } : undefined,
        requestOf: () => (asked ? { onCancel } : null),
      });
    const before = mode(true, false);
    if (before.kind !== "ask") throw new Error("頼む入口がありません");
    before.onAsk();
    expect(ask).toHaveBeenCalledWith(ids.merge);
    expect(mode(true, true)).toEqual({ kind: "asked", onCancel });
    expect(mode(false, true)).toMatchObject({ kind: "run", onCancel });
  });

  it("ゲストには実行の入口を出さず、ログインの道があればそれを、無ければ止める", () => {
    const onSignIn = async () => {};
    expect(
      graphComposerMode({
        selected: [ids.merge],
        byId,
        signedIn: false,
        onSignIn,
        runUrl,
      }),
    ).toEqual({ kind: "signIn", onSignIn });
    expect(
      graphComposerMode({
        selected: [ids.merge],
        byId,
        signedIn: false,
        runUrl,
      }),
    ).toEqual({ kind: "blocked" });
  });

  it("ほかの人の回答待ちの指示は、置いた人の AI を待つ", () => {
    const others = new Map(byId);
    const merge = byId.get(ids.merge);
    if (!merge) throw new Error("カードがありません");
    others.set(ids.merge, { ...merge, mine: false });
    expect(
      graphComposerMode({
        selected: [ids.merge],
        byId: others,
        signedIn: true,
        runUrl,
      }),
    ).toEqual({ kind: "waitingOthers" });
  });

  it("回答の入ったカードや決めた内容の先には書け、何も選んでいなければ書けない", () => {
    expect(
      graphComposerMode({
        selected: [GRAPH_ROOT_ID, ids.pain],
        byId,
        signedIn: true,
        runUrl,
      }),
    ).toEqual({ kind: "compose" });
    expect(
      graphComposerMode({ selected: [], byId, signedIn: true, runUrl }),
    ).toEqual({ kind: "blocked" });
  });
});
