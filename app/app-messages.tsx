"use client";

import { usePathname } from "next/navigation";
import { NextIntlClientProvider, useLocale, useMessages } from "next-intl";
import { type ReactNode, use, useEffect } from "react";
import type { AppLocale } from "@/contracts/app-locale";
import { documentLangForPath } from "@/contracts/document-lang";
import { afterPageLoad } from "@/lib/analytics/after-page-load";
import {
  type ClientMessages,
  isPublicMessagesOnly,
} from "@/lib/i18n/public-messages";

const loadAppMessages: Record<AppLocale, () => Promise<ClientMessages["app"]>> =
  {
    ja: () => import("@/messages/ja/app.json").then((file) => file.default),
    en: () => import("@/messages/en/app.json").then((file) => file.default),
  };
// use() に毎回同じ Promise を渡すため、言語ごとに 1 つだけ持つ。失敗したら次に開くときに取り直す。
const loading = new Map<AppLocale, Promise<ClientMessages>>();

function readAppMessages(locale: AppLocale): Promise<ClientMessages> {
  const started = loading.get(locale);
  if (started) return started;
  const request = loadAppMessages[locale]().then((app) => ({ app }));
  request.catch(() => loading.delete(locale));
  loading.set(locale, request);
  return request;
}

/**
 * アプリの画面の文言をそろえる。公開ページの HTML には文言の一部だけを載せるので（lib/i18n/public-messages.ts）、
 * 公開ページからアプリの画面へ画面の中で移ったときは、ここで全部の文言を読んでから次の画面を出す。
 * 押してから待たせないよう、公開ページの読み込み（load）が終わったら先に取っておく。
 * アプリの画面を直接開いたときと、ログインした人には、最初から全部の文言が届いている。
 */
export function AppMessages({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const locale = useLocale();
  const received = useMessages();
  const partial = isPublicMessagesOnly(received);
  useEffect(() => {
    if (!partial) return;
    return afterPageLoad(document, window, () => {
      readAppMessages(locale).catch(() => {});
    });
  }, [partial, locale]);
  const messages: ClientMessages =
    partial && documentLangForPath(pathname) === null
      ? use(readAppMessages(locale))
      : received;
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
