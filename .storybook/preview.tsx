import type { Preview } from "@storybook/nextjs-vite";
import { Geist_Mono, Noto_Sans_JP } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import appMessages from "../messages/ja/app.json";
import landingMessages from "../messages/ja/landing.json";
import "../app/globals.css";

const storybookMessages = { app: appMessages, landing: landingMessages };

const notoSans = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  display: "swap",
  preload: false,
});
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

const preview: Preview = {
  // Storybook は Next.js の App Router 外で描画するため、翻訳コンテキストを明示する。
  // ブラウザテストの日本語表示と useTranslations / useLocale の前提をそろえる。
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="ja" messages={storybookMessages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
  parameters: {
    nextjs: { appDirectory: true },
  },
  async beforeEach({ parameters }) {
    if (parameters.outcomeFollowThrough) {
      const { worker, startMockWorker } = await import("../app/mocks/browser");
      const { createOutcomeFollowThroughHandlers } = await import(
        "../app/mocks/outcome-follow-through"
      );
      await startMockWorker({ onUnhandledFrame: "bypass", quiet: true });
      worker.use(...createOutcomeFollowThroughHandlers());
      return () => worker.resetHandlers();
    }
    if (parameters.outcomePrd) {
      const { worker, startMockWorker } = await import("../app/mocks/browser");
      const { createOutcomePrdHandlers } = await import(
        "../app/mocks/outcome-prd"
      );
      await startMockWorker({ onUnhandledFrame: "bypass", quiet: true });
      worker.use(...createOutcomePrdHandlers());
      return () => worker.resetHandlers();
    }
    if (parameters.outcomeMockup) {
      const { worker, startMockWorker } = await import("../app/mocks/browser");
      const { createOutcomeMockupHandlers } = await import(
        "../app/mocks/outcome-mockup"
      );
      await startMockWorker({ onUnhandledFrame: "bypass", quiet: true });
      worker.use(...createOutcomeMockupHandlers());
      return () => worker.resetHandlers();
    }
    if (parameters.outcomeReflection) {
      const { worker, startMockWorker } = await import("../app/mocks/browser");
      const { createOutcomeReflectionHandlers } = await import(
        "../app/mocks/outcome-reflection"
      );
      await startMockWorker({ onUnhandledFrame: "bypass", quiet: true });
      worker.use(...createOutcomeReflectionHandlers());
      return () => worker.resetHandlers();
    }
    if (!parameters.activeRoomConnection) return;
    const { worker, startMockWorker } = await import("../app/mocks/browser");
    const { activeRoomConnectionHandlers } = await import(
      "../app/mocks/active-room-connection"
    );
    await startMockWorker({ onUnhandledFrame: "bypass", quiet: true });
    worker.use(...activeRoomConnectionHandlers);
    return () => worker.resetHandlers();
  },
  async beforeAll() {
    if (typeof window === "undefined") return;
    // Storybook の iframe は <html lang="en"> で始まる。本番（app/layout.tsx）と同じく
    // 表示言語を html に載せ、英語向けの :lang(en) が日本語の story に当たらないようにする。
    document.documentElement.lang = "ja";
    // Portalも同じフォントを継承し、各storyの高さや配置は変えない。
    document.documentElement.classList.add(
      notoSans.variable,
      geistMono.variable,
    );
    if (import.meta.env.NEXT_PUBLIC_USE_MSW !== "true") return;
    try {
      const { startMockWorker } = await import("../app/mocks/browser");
      await startMockWorker({
        onUnhandledFrame: "warn",
        quiet: true,
      });
    } catch (error) {
      console.error("[MSW] Failed to start the mock service worker:", error);
    }
  },
};

export default preview;
