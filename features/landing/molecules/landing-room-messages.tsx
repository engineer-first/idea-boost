import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import type { AppLocale } from "@/lib/i18n/locale";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";

/**
 * 実演に使うルームの部品が読む文言だけを渡す。画面全体の文言はブラウザの言語で決まるので、
 * 日本語のブラウザで /en を開いても、部品の文言がページの言語にそろうようにする。
 */
export function LandingRoomMessages({
  locale,
  children,
}: {
  locale: AppLocale;
  children: ReactNode;
}) {
  const app = locale === "ja" ? appJa : appEn;
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{
        app: {
          boardCanvas: {
            unnamedParticipant: app.boardCanvas.unnamedParticipant,
          },
          boardLocation: app.boardLocation,
          boardReaction: app.boardReaction,
          boardSample: app.boardSample,
          boardStickyNote: app.boardStickyNote,
        },
      }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
