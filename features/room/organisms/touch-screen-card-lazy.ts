import { lazyModule } from "../logic/lazy-module";

/**
 * 触れる画面案の部品。画面案のあるルームでだけ要るので、ルームの最初の JS に入れず、出すときに読む。
 * 静的に import すると最初の JS に戻るので、ここからだけ使う。
 */
export const touchScreenCard = lazyModule(
  () => import("../molecules/touch-screen-card"),
);
