import type { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";

export type ClientMessages = NonNullable<
  ComponentProps<typeof NextIntlClientProvider>["messages"]
>;

/** 公開ページの HTML に載せる文言だけを持つ印。アプリの画面で使う文言（login）が入っていない。 */
export function isPublicMessagesOnly(messages: ClientMessages): boolean {
  return messages.app?.login === undefined;
}

/**
 * ログインしていない人の公開ページの HTML に載せる文言（エラー・見つからない画面と、共通のダイアログ）。
 * 全部（圧縮後でも約 35 KB）を載せると、使わない文言のために最初の表示が遅れる。
 * 公開ページの本文は messages/<言語>/landing.json をサーバーで読むので、ここには要らない。
 */
export function toPublicMessages({ app }: ClientMessages): ClientMessages {
  return { app: { common: app?.common, routeStatus: app?.routeStatus } };
}
