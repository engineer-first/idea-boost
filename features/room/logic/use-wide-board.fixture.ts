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

/** スマホ縦の幅を途中で切り替えられる。返した関数で幅を替え、変化を知らせる。テストの終わりに戻す。 */
export function mockSwitchablePhoneWidth(
  initial: boolean,
): (phone: boolean) => void {
  const original = window.matchMedia;
  let phone = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return phone && query === PHONE_BOARD_QUERY;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) =>
      listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
  onTestFinished(() => {
    window.matchMedia = original;
  });
  return (next) => {
    phone = next;
    for (const listener of [...listeners]) listener();
  };
}
