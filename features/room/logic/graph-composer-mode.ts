import type { GraphCard } from "@/contracts/outcome-graph";
import { canContinueFrom } from "./outcome-graph-layout";

/** 選んだカードで、次にできること。 */
export type GraphComposerMode =
  | { kind: "compose" }
  /** onCancel は、まだ AI が受け取っていない依頼をやめる。 */
  | { kind: "run"; url: string; onCancel?: () => void }
  /** 待ち受けている自分の AI に、その場で頼める（ADR 0075）。 */
  | { kind: "ask"; onAsk: () => void }
  | { kind: "asked"; onCancel?: () => void }
  | { kind: "signIn"; onSignIn: () => Promise<void> }
  | { kind: "waitingOthers" }
  | { kind: "blocked" };

/**
 * 選んだカードで次にできること。1 枚だけ選んだのが回答待ちの指示なら実行の入口や待つことを、
 * そうでなく先に続けられるなら書く欄を出す。/graph と続きのキャンバスで同じにする。
 * 自分の Claude で実行できるのは、ログインした人の自分のカードだけ。
 */
export function graphComposerMode({
  selected,
  byId,
  signedIn,
  onSignIn,
  runUrl,
  listening,
  requestOf,
}: {
  selected: readonly string[];
  byId: ReadonlyMap<string, GraphCard>;
  signedIn: boolean;
  onSignIn?: () => Promise<void>;
  /** カードを自分の Claude で実行する入口。 */
  runUrl: (cardId: string) => string;
  /** 自分の AI が待ち受けているときだけ渡す。 */
  listening?: { ask: (cardId: string) => void };
  /** 答えを待っている、このカードの依頼。 */
  requestOf?: (cardId: string) => { onCancel?: () => void } | null;
}): GraphComposerMode {
  const only = selected.length === 1 ? byId.get(selected[0] ?? "") : undefined;
  if (only?.kind === "prompt" && only.answer === null) {
    if (!only.mine) return { kind: "waitingOthers" };
    const asked = requestOf?.(only.id) ?? null;
    if (listening)
      return asked
        ? { kind: "asked", ...asked }
        : { kind: "ask", onAsk: () => listening.ask(only.id) };
    if (signedIn) return { kind: "run", url: runUrl(only.id), ...asked };
    return onSignIn ? { kind: "signIn", onSignIn } : { kind: "blocked" };
  }
  return selected.length > 0 &&
    selected.every((id) => canContinueFrom(id, byId))
    ? { kind: "compose" }
    : { kind: "blocked" };
}
