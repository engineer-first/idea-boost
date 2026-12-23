import { lazyModule } from "../logic/lazy-module";

/**
 * 節の入力欄（CodeMirror と yjs）。ルームの最初の JS に入れないよう、企画書を出すときに読む。
 * 静的に import すると最初の JS に戻るので、ここからだけ使う。
 */
export const outcomePrdSections = lazyModule(
  () => import("./outcome-prd-sections"),
);
