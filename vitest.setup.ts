import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import { server } from "./app/mocks/node";
import { discardEarlyRoomSockets } from "./lib/room-client/room-client";
import appMessages from "./messages/ja/app.json";

declare module "vitest" {
  // 型引数はvitestの宣言と同じ形にそろえる（そろえないと宣言を合成できない）。
  interface Matchers<
    R extends void | Promise<void> = void | Promise<void>,
    T = unknown,
  > {
    /**
     * 要素のinline styleに書かれた値そのものを確かめる。
     * `toHaveStyle` はcomputed styleを見るため、`var()` を含む式は解決後の値になり、
     * 文書から外れた要素では空になる。Reactが渡した式を確かめるときはこちらを使う。
     */
    toHaveInlineStyle(styles: Record<string, string>): R;
  }
}

const toCssProperty = (name: string) =>
  name.startsWith("--")
    ? name
    : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

expect.extend({
  toHaveInlineStyle(received: unknown, styles: Record<string, string>) {
    if (!(received instanceof HTMLElement || received instanceof SVGElement)) {
      // .not でも黙って通さないよう、結果を返さずに落とす。
      throw new TypeError("toHaveInlineStyle には要素を渡してください");
    }
    // 期待値も同じCSS実装に通し、キーワードの順序などの書き方の差を吸収する。
    const normalizer = document.createElement("div");
    const expected: Record<string, string> = {};
    const actual: Record<string, string> = {};
    for (const [name, value] of Object.entries(styles)) {
      const property = toCssProperty(name);
      normalizer.style.setProperty(property, value);
      expected[property] = normalizer.style.getPropertyValue(property);
      // 解釈できない期待値は空になり、未設定の要素と空どうしで一致してしまう。
      if (value !== "" && expected[property] === "")
        throw new TypeError(
          `toHaveInlineStyle: ${property} の期待値 "${value}" をCSSとして解釈できません`,
        );
      actual[property] = received.style.getPropertyValue(property);
    }
    return {
      pass: this.equals(actual, expected),
      message: () =>
        `inline style が${this.isNot ? "一致しています" : "一致しません"}`,
      actual,
      expected,
    };
  },
});

// jsdom 31.1 から pointer capture の3つのメソッドと window.matchMedia が入った。
// pointer capture は合成した pointerdown を有効なポインターとして記録しないため、マウス（id 1）以外の
// pointerId と文書から外れた要素では必ず例外を投げる。matchMedia は jsdom の既定の窓の大きさで
// query を評価するので、画面幅で切り替える部品が判定できない環境（広い画面扱い）と違う形で描かれる。
// 本番のコードはどちらも無い環境で動くよう書いてあり、単体テストはその前提で、要るテストだけ
// 要素や window ごとに差し替える（vi.fn など）。31.0 までと同じく、どちらも無い環境に戻す。
// node 環境のテストには Element も window も無い。
if (typeof Element !== "undefined") {
  for (const method of [
    "setPointerCapture",
    "releasePointerCapture",
    "hasPointerCapture",
  ] as const) {
    delete (Element.prototype as Partial<Element>)[method];
  }
}
if (typeof window !== "undefined") {
  delete (window as Partial<Window>).matchMedia;
  // コマ（requestAnimationFrame）は、いつも本物の時計で進める。jsdom は次のコマの予約に、その時の
  // setTimeout を使う。vi.useFakeTimers の間に予約が入り（フォーカスのある要素が消えたときなど）、
  // そのまま本物の時計へ戻すと、予約が残ったまま動かず、同じファイルの後のテストにコマが来なくなる。
  // コマの時刻も、ブラウザと同じく performance.now() と同じ時計で渡す（jsdom は窓を作ったときが起点）。
  const setRealTimeout = window.setTimeout.bind(window);
  const callbacks = new Map<number, FrameRequestCallback>();
  let lastHandle = 0;
  let scheduled = false;
  const runFrame = () => {
    scheduled = false;
    for (const handle of [...callbacks.keys()]) {
      // 先に走った関数が取り消していれば、もう無い。
      const callback = callbacks.get(handle);
      callbacks.delete(handle);
      try {
        callback?.(performance.now());
      } catch (error) {
        // 1 つが失敗しても、同じコマの残りは走らせる。失敗は隠さず、テストの実行を落とす。
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  };
  window.requestAnimationFrame = (callback) => {
    callbacks.set(++lastHandle, callback);
    if (!scheduled) setRealTimeout(runFrame, 1000 / 60);
    scheduled = true;
    return lastHandle;
  };
  window.cancelAnimationFrame = (handle) => void callbacks.delete(handle);
  // 窓を片づけた後に走らせない。
  afterAll(() => callbacks.clear());
}

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
// globals:trueを使わない構成のため、Testing Libraryのレンダリング結果を
// 各テスト後に明示的に破棄する。省略すると同一ファイル内の後続テストで
// 前のテストのDOMが残り、getByRole等が複数要素にヒットして失敗する。
afterEach(() => cleanup());
// 移る前に張ったルームの接続（lib/room-client）を、次のテストの画面に引き継がせない。
afterEach(() => discardEarlyRoomSockets());
afterAll(() => server.close());

// 単体テストの画面は日本語で描く。本番と同じ next-intl の翻訳処理を通すので、
// 辞書に無いキーや書式の誤りはテストで分かる。別の言語が要るテストは個別に差し替える。
const testMessages = { app: appMessages };
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  // フックの依存配列に入れても再実行が続かないよう、名前空間ごとに同じ関数を返す。
  const translators = new Map<string, unknown>();
  return {
    ...actual,
    useLocale: () => "ja",
    useTranslations: (namespace?: string) => {
      const key = namespace ?? "";
      const cached = translators.get(key);
      if (cached) return cached;
      const translator = actual.createTranslator({
        locale: "ja",
        messages: testMessages,
        namespace: namespace as never,
        onError: (error) => {
          throw error;
        },
      });
      translators.set(key, translator);
      return translator;
    },
  };
});
vi.mock("next-intl/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl/server")>();
  return {
    ...actual,
    getLocale: async () => "ja",
    getMessages: async () => testMessages,
  };
});
