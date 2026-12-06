import { onTestFinished } from "vitest";
import { PHONE_BOARD_QUERY } from "./use-wide-board";

/** スマホ縦の幅（640 未満）だけを当て、ほかの幅の問い合わせは外れにする。テストの終わりに戻す。 */
export function mockPhoneWidth(): void {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === PHONE_BOARD_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  onTestFinished(() => {
    window.matchMedia = original;
  });
}
